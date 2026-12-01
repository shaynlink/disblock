//! Version and capability metadata shared by the editor and the server.

/// Current wire format accepted by the bot program API.
pub const PROGRAM_VERSION: u8 = 2;

/// Checked-in Discord capability registry. The web client imports the same JSON file.
pub const CAPABILITY_REGISTRY_JSON: &str = include_str!(concat!(
    env!("CARGO_MANIFEST_DIR"),
    "/../../discord-capabilities.json"
));

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn registry_matches_the_program_version_and_has_unique_ids() {
        let registry: serde_json::Value = serde_json::from_str(CAPABILITY_REGISTRY_JSON).unwrap();
        assert_eq!(registry["program_version"], PROGRAM_VERSION);
        let capabilities = registry["capabilities"].as_array().unwrap();
        assert!(!capabilities.is_empty());
        let mut ids = std::collections::HashSet::new();
        for capability in capabilities {
            assert!(ids.insert(capability["id"].as_str().unwrap()));
            assert!(!capability["blocks"].as_array().unwrap().is_empty());
        }
    }
}
