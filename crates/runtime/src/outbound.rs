//! The HTTP client of the "HTTP request" block: one client shared by every
//! bot, so connections and TLS sessions are reused, whose DNS resolver only
//! hands out public addresses. Connecting is pinned to the addresses that were
//! checked, so a host cannot answer with a public address to the check and a
//! private one to the connection.

use disblock_program::French;
use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::sync::Arc;

use reqwest::dns::{Addrs, Name, Resolve, Resolving};
use thiserror::Error;

/// Why an outbound request was refused before connecting.
#[derive(Debug, Error)]
pub enum Refused {
    #[error("HTTP requests cannot target private or local IP addresses")]
    PrivateLiteral,
    #[error("HTTP requests cannot target localhost or internal domains")]
    InternalName,
    #[error("failed to resolve HTTP request host: {0}")]
    Resolve(std::io::Error),
    #[error("HTTP request host resolved to no addresses")]
    NoAddress,
    #[error("HTTP requests cannot connect to private or internal network addresses")]
    PrivateAddress,
}

impl French for Refused {
    fn french(&self) -> String {
        match self {
            Self::PrivateLiteral => {
                "une requête HTTP ne peut pas viser une adresse IP privée ou locale".to_owned()
            }
            Self::InternalName => {
                "une requête HTTP ne peut pas viser localhost ni un domaine interne".to_owned()
            }
            Self::Resolve(error) => {
                format!("l'hôte de la requête HTTP est introuvable : {error}")
            }
            Self::NoAddress => "l'hôte de la requête HTTP n'a aucune adresse".to_owned(),
            Self::PrivateAddress => {
                "une requête HTTP ne peut pas se connecter à une adresse privée ou interne"
                    .to_owned()
            }
        }
    }
}

/// The client every "HTTP request" block sends through. It never follows
/// redirects: a public host could redirect to a private one.
pub fn client() -> reqwest::Result<reqwest::Client> {
    reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .user_agent("disblock-bot/1.0")
        .dns_resolver(Arc::new(PublicResolver))
        .build()
}

/// Checks a URL host before sending. Names are checked again, address by
/// address, when the resolver looks them up.
pub fn check_host(host: &str) -> Result<(), Refused> {
    let unbracketed = host
        .strip_prefix('[')
        .and_then(|inner| inner.strip_suffix(']'))
        .unwrap_or(host);
    if let Ok(ip) = unbracketed.parse::<IpAddr>() {
        return if is_public_ip(ip) {
            Ok(())
        } else {
            Err(Refused::PrivateLiteral)
        };
    }
    let lower = host.trim_end_matches('.').to_ascii_lowercase();
    if lower.is_empty()
        || lower == "localhost"
        || lower.ends_with(".localhost")
        || lower.ends_with(".local")
        || lower.ends_with(".internal")
    {
        return Err(Refused::InternalName);
    }
    Ok(())
}

/// The refusal behind a failed send, if the resolver refused the host.
pub fn refusal(error: &reqwest::Error) -> Option<&Refused> {
    let mut source: Option<&(dyn std::error::Error + 'static)> = Some(error);
    while let Some(current) = source {
        if let Some(refused) = current.downcast_ref::<Refused>() {
            return Some(refused);
        }
        source = current.source();
    }
    None
}

struct PublicResolver;

impl Resolve for PublicResolver {
    fn resolve(&self, name: Name) -> Resolving {
        let host = name.as_str().to_owned();
        Box::pin(async move {
            let addrs: Vec<_> = tokio::net::lookup_host((host.as_str(), 0))
                .await
                .map_err(Refused::Resolve)?
                .collect();
            if addrs.is_empty() {
                return Err(Refused::NoAddress.into());
            }
            if addrs.iter().any(|addr| !is_public_ip(addr.ip())) {
                return Err(Refused::PrivateAddress.into());
            }
            Ok(Box::new(addrs.into_iter()) as Addrs)
        })
    }
}

pub fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_ipv4(v4),
        IpAddr::V6(v6) => is_public_ipv6(v6),
    }
}

fn is_public_ipv4(v4: Ipv4Addr) -> bool {
    let octets = v4.octets();
    let is_cgnat = octets[0] == 100 && (octets[1] & 0b1100_0000) == 64;
    let is_benchmark = octets[0] == 198 && matches!(octets[1], 18 | 19);
    let is_ietf_protocol = octets[0] == 192 && octets[1] == 0 && octets[2] == 0;
    let is_reserved_or_zero = octets[0] == 0 || octets[0] >= 240;
    !(v4.is_private()
        || v4.is_loopback()
        || v4.is_link_local()
        || v4.is_broadcast()
        || v4.is_documentation()
        || v4.is_unspecified()
        || v4.is_multicast()
        || is_cgnat
        || is_benchmark
        || is_ietf_protocol
        || is_reserved_or_zero)
}

fn is_public_ipv6(v6: Ipv6Addr) -> bool {
    if let Some(mapped) = v6.to_ipv4_mapped() {
        return is_public_ipv4(mapped);
    }
    let segments = v6.segments();
    let embedded = |high: u16, low: u16| {
        let [a, b] = high.to_be_bytes();
        let [c, d] = low.to_be_bytes();
        Ipv4Addr::new(a, b, c, d)
    };
    // IPv4-compatible addresses (`::a.b.c.d`), except `::` and `::1`.
    if segments[0..6] == [0; 6] && segments[6..8] != [0, 0] && segments[6..8] != [0, 1] {
        return is_public_ipv4(embedded(segments[6], segments[7]));
    }
    // NAT64 (`64:ff9b::/96`): a NAT64 gateway forwards to the embedded IPv4.
    if segments[0..6] == [0x64, 0xff9b, 0, 0, 0, 0] {
        return is_public_ipv4(embedded(segments[6], segments[7]));
    }
    // 6to4 (`2002::/16`): a relay forwards to the IPv4 in bits 16 to 47.
    if segments[0] == 0x2002 {
        return is_public_ipv4(embedded(segments[1], segments[2]));
    }
    // Local-use NAT64 (`64:ff9b:1::/48`) and Teredo (`2001::/32`) tunnel to
    // IPv4 addresses that cannot be checked here.
    let is_local_nat64 = segments[0..3] == [0x64, 0xff9b, 1];
    let is_teredo = segments[0..2] == [0x2001, 0];
    let is_documentation = segments[0..2] == [0x2001, 0x0db8];
    !(v6.is_loopback()
        || v6.is_unspecified()
        || v6.is_multicast()
        || v6.is_unique_local()
        || v6.is_unicast_link_local()
        || is_local_nat64
        || is_teredo
        || is_documentation)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v6(text: &str) -> IpAddr {
        IpAddr::V6(text.parse().expect("IPv6 address"))
    }

    #[test]
    fn validates_public_ips_for_outbound_http() {
        assert!(is_public_ip(IpAddr::V4(Ipv4Addr::new(1, 1, 1, 1))));
        assert!(is_public_ip(v6("2606:4700:4700::1111")));

        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(127, 0, 0, 1))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(10, 0, 0, 5))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(172, 16, 0, 1))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(192, 168, 1, 1))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(169, 254, 169, 254))));
        assert!(!is_public_ip(IpAddr::V4(Ipv4Addr::new(100, 64, 0, 1))));
        assert!(!is_public_ip(IpAddr::V6(Ipv6Addr::LOCALHOST)));
        assert!(!is_public_ip(v6("fc00::1")));
        assert!(!is_public_ip(v6("fe80::1")));
        assert!(!is_public_ip(v6("::ffff:127.0.0.1")));
    }

    #[test]
    fn checks_the_ipv4_inside_translation_prefixes() {
        assert!(!is_public_ip(v6("64:ff9b::7f00:1")));
        assert!(!is_public_ip(v6("64:ff9b::a9fe:a9fe")));
        assert!(is_public_ip(v6("64:ff9b::101:101")));
        assert!(!is_public_ip(v6("2002:a00:1::1")));
        assert!(!is_public_ip(v6("2002:7f00:1::")));
        assert!(is_public_ip(v6("2002:101:101::1")));
        assert!(!is_public_ip(v6("64:ff9b:1::101:101")));
        assert!(!is_public_ip(v6("2001:0:4136:e378:8000:63bf:3fff:fdd2")));
    }

    #[test]
    fn refuses_internal_hosts_before_sending() {
        assert!(check_host("example.com").is_ok());
        assert!(check_host("[2606:4700:4700::1111]").is_ok());
        assert!(matches!(
            check_host("127.0.0.1"),
            Err(Refused::PrivateLiteral)
        ));
        assert!(matches!(check_host("[::1]"), Err(Refused::PrivateLiteral)));
        assert!(matches!(
            check_host("[64:ff9b::a00:1]"),
            Err(Refused::PrivateLiteral)
        ));
        assert!(matches!(
            check_host("LOCALHOST."),
            Err(Refused::InternalName)
        ));
        assert!(matches!(
            check_host("db.internal"),
            Err(Refused::InternalName)
        ));
    }

    #[tokio::test]
    async fn the_resolver_refuses_names_of_private_addresses() {
        let _ = rustls::crypto::ring::default_provider().install_default();
        let error = client()
            .expect("client")
            .get("https://localhost.:9/")
            .send()
            .await
            .expect_err("localhost resolves to a loopback address");
        assert!(matches!(refusal(&error), Some(Refused::PrivateAddress)));
    }
}
