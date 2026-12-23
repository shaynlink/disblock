use crate::model::Program;

/// The JSON Schema of a [`Program`], for tools that write or explain one. It
/// says what [`Program`] deserializes from; only compiling checks the rules of
/// Disblock and Discord.
#[must_use]
pub fn json_schema() -> serde_json::Value {
    schemars::schema_for!(Program).to_value()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn describes_every_trigger_and_action() {
        let schema = json_schema();
        for name in ["Trigger", "Statement"] {
            let variants = schema["$defs"][name]["oneOf"].as_array().expect("variants");
            for variant in variants {
                let kind = variant["properties"]["type"]["const"]
                    .as_str()
                    .expect("type");
                assert!(variant["description"].is_string(), "{name}.{kind}");
            }
        }
    }
}
