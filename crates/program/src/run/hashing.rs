//! Hashes and signatures of texts, and the forms they are written in.

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD as BASE64;
use hmac::{Hmac, KeyInit as _, Mac as _};
use md5::Md5;
use sha1::Sha1;
use sha2::{Digest as _, Sha256, Sha512};

use super::RunError;
use crate::model::{HashAlgorithm, HmacAlgorithm, SignatureEncoding};

/// The hash of a text's UTF-8 bytes, in lowercase hexadecimal.
pub(super) fn hash_text(algorithm: HashAlgorithm, value: &str) -> String {
    match algorithm {
        HashAlgorithm::Md5 => hex::encode(Md5::digest(value)),
        HashAlgorithm::Sha1 => hex::encode(Sha1::digest(value)),
        HashAlgorithm::Sha256 => hex::encode(Sha256::digest(value)),
        HashAlgorithm::Sha512 => hex::encode(Sha512::digest(value)),
        HashAlgorithm::Crc32 => format!("{:08x}", crc32fast::hash(value.as_bytes())),
    }
}

/// Signs a text with a key. The bot's secrets are only filled in when an HTTP request leaves, so a
/// key that names one would sign with the name: it is refused.
pub(super) fn sign_text(
    algorithm: HmacAlgorithm,
    encoding: SignatureEncoding,
    value: &str,
    key: &str,
) -> Result<String, RunError> {
    if key.is_empty() {
        return Err(RunError::EmptySignatureKey);
    }
    if key.contains("{secret:") {
        return Err(RunError::SecretSignatureKey);
    }
    let signature = match algorithm {
        HmacAlgorithm::Sha256 => {
            let mut mac = Hmac::<Sha256>::new_from_slice(key.as_bytes())
                .map_err(|_| RunError::EmptySignatureKey)?;
            mac.update(value.as_bytes());
            mac.finalize().into_bytes().to_vec()
        }
        HmacAlgorithm::Sha512 => {
            let mut mac = Hmac::<Sha512>::new_from_slice(key.as_bytes())
                .map_err(|_| RunError::EmptySignatureKey)?;
            mac.update(value.as_bytes());
            mac.finalize().into_bytes().to_vec()
        }
    };
    Ok(match encoding {
        SignatureEncoding::Hex => hex::encode(signature),
        SignatureEncoding::Base64 => BASE64.encode(signature),
    })
}
