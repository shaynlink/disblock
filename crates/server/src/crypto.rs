use std::sync::Arc;

use aes_gcm::aead::{Aead, Generate, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use thiserror::Error;
use uuid::Uuid;

#[derive(Debug, Error)]
pub enum CryptoError {
    #[error("bot token encryption failed")]
    Encrypt,
    #[error("bot token decryption failed: wrong key or tampered data")]
    Decrypt,
}

/// Encrypts bot tokens at rest with AES-256-GCM.
///
/// The bot id is bound as associated data, so a ciphertext copied onto another
/// bot row does not decrypt.
#[derive(Clone)]
pub struct TokenCipher {
    cipher: Arc<Aes256Gcm>,
}

pub struct Sealed {
    pub nonce: Vec<u8>,
    pub ciphertext: Vec<u8>,
}

impl TokenCipher {
    pub fn new(key: &[u8; 32]) -> Self {
        Self {
            cipher: Arc::new(Aes256Gcm::new(key.into())),
        }
    }

    pub fn seal(&self, bot_id: Uuid, token: &str) -> Result<Sealed, CryptoError> {
        self.seal_aad(bot_id.as_bytes(), token)
    }

    pub fn open(
        &self,
        bot_id: Uuid,
        nonce: &[u8],
        ciphertext: &[u8],
    ) -> Result<String, CryptoError> {
        self.open_aad(bot_id.as_bytes(), nonce, ciphertext)
    }

    /// Seal an incoming webhook's signing secret, bound to the environment that receives it.
    pub fn seal_webhook_secret(
        &self,
        environment_id: Uuid,
        webhook_name: &str,
        secret: &str,
    ) -> Result<Sealed, CryptoError> {
        let aad = webhook_aad(environment_id, webhook_name);
        self.seal_aad(&aad, secret)
    }

    pub fn open_webhook_secret(
        &self,
        environment_id: Uuid,
        webhook_name: &str,
        nonce: &[u8],
        ciphertext: &[u8],
    ) -> Result<String, CryptoError> {
        let aad = webhook_aad(environment_id, webhook_name);
        self.open_aad(&aad, nonce, ciphertext)
    }

    /// Seal a reusable bot secret. The secret name is authenticated with the environment ID
    /// so a ciphertext cannot be copied to another environment or renamed to another secret.
    /// A production environment shares its bot's ID, so secrets sealed before environments
    /// existed still open.
    pub fn seal_bot_secret(
        &self,
        environment_id: Uuid,
        name: &str,
        secret: &str,
    ) -> Result<Sealed, CryptoError> {
        let aad = bot_secret_aad(environment_id, name);
        self.seal_aad(&aad, secret)
    }

    /// Open a reusable bot secret previously sealed by [`Self::seal_bot_secret`].
    pub fn open_bot_secret(
        &self,
        environment_id: Uuid,
        name: &str,
        nonce: &[u8],
        ciphertext: &[u8],
    ) -> Result<String, CryptoError> {
        let aad = bot_secret_aad(environment_id, name);
        self.open_aad(&aad, nonce, ciphertext)
    }

    /// Seal the secret an outgoing webhook signs with, bound to that webhook.
    pub fn seal_outgoing_webhook_secret(
        &self,
        webhook_id: Uuid,
        secret: &str,
    ) -> Result<Sealed, CryptoError> {
        self.seal_aad(&outgoing_webhook_aad(webhook_id), secret)
    }

    pub fn open_outgoing_webhook_secret(
        &self,
        webhook_id: Uuid,
        nonce: &[u8],
        ciphertext: &[u8],
    ) -> Result<String, CryptoError> {
        self.open_aad(&outgoing_webhook_aad(webhook_id), nonce, ciphertext)
    }

    fn seal_aad(&self, aad: &[u8], plaintext: &str) -> Result<Sealed, CryptoError> {
        let nonce = Nonce::generate();
        let ciphertext = self
            .cipher
            .encrypt(
                &nonce,
                Payload {
                    msg: plaintext.as_bytes(),
                    aad,
                },
            )
            .map_err(|_| CryptoError::Encrypt)?;
        Ok(Sealed {
            nonce: nonce.to_vec(),
            ciphertext,
        })
    }

    fn open_aad(&self, aad: &[u8], nonce: &[u8], ciphertext: &[u8]) -> Result<String, CryptoError> {
        let nonce = Nonce::try_from(nonce).map_err(|_| CryptoError::Decrypt)?;
        let plaintext = self
            .cipher
            .decrypt(
                &nonce,
                Payload {
                    msg: ciphertext,
                    aad,
                },
            )
            .map_err(|_| CryptoError::Decrypt)?;
        String::from_utf8(plaintext).map_err(|_| CryptoError::Decrypt)
    }
}

fn webhook_aad(environment_id: Uuid, webhook_name: &str) -> Vec<u8> {
    format!("webhook:{environment_id}:{webhook_name}").into_bytes()
}

fn outgoing_webhook_aad(webhook_id: Uuid) -> Vec<u8> {
    format!("outgoing-webhook:{webhook_id}").into_bytes()
}

fn bot_secret_aad(environment_id: Uuid, name: &str) -> Vec<u8> {
    format!("bot-secret:{environment_id}:{name}").into_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn round_trips_and_binds_the_bot_id() {
        let cipher = TokenCipher::new(&[7; 32]);
        let bot = Uuid::new_v4();
        let sealed = cipher.seal(bot, "secret-token").expect("seal");
        assert_eq!(
            cipher
                .open(bot, &sealed.nonce, &sealed.ciphertext)
                .expect("open"),
            "secret-token"
        );
        assert!(
            cipher
                .open(Uuid::new_v4(), &sealed.nonce, &sealed.ciphertext)
                .is_err()
        );
    }

    #[test]
    fn binds_webhook_secrets_to_bot_and_webhook_name() {
        let cipher = TokenCipher::new(&[9; 32]);
        let bot = Uuid::new_v4();
        let sealed = cipher
            .seal_webhook_secret(bot, "github", "whsec_abc")
            .expect("seal");
        assert_eq!(
            cipher
                .open_webhook_secret(bot, "github", &sealed.nonce, &sealed.ciphertext)
                .expect("open"),
            "whsec_abc"
        );
        assert!(
            cipher
                .open_webhook_secret(bot, "stripe", &sealed.nonce, &sealed.ciphertext)
                .is_err()
        );
        assert!(cipher.open(bot, &sealed.nonce, &sealed.ciphertext).is_err());
    }

    #[test]
    fn binds_bot_secrets_to_bot_and_name() {
        let cipher = TokenCipher::new(&[3; 32]);
        let bot = Uuid::new_v4();
        let sealed = cipher
            .seal_bot_secret(bot, "weather_api", "token-value")
            .expect("seal");
        assert_eq!(
            cipher
                .open_bot_secret(bot, "weather_api", &sealed.nonce, &sealed.ciphertext)
                .expect("open"),
            "token-value"
        );
        assert!(
            cipher
                .open_bot_secret(bot, "other", &sealed.nonce, &sealed.ciphertext)
                .is_err()
        );
        assert!(
            cipher
                .open_bot_secret(
                    Uuid::new_v4(),
                    "weather_api",
                    &sealed.nonce,
                    &sealed.ciphertext
                )
                .is_err()
        );
    }
}
