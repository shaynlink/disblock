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

    /// The editor turns every program back into blocks: `web/src/blocks/fromProgram.test.ts`
    /// draws programs from this schema, so that a new trigger, action or value is tried too.
    const FIXTURE: &str = include_str!("../fixtures/program_schema.json");

    fn without_descriptions(value: serde_json::Value) -> serde_json::Value {
        use serde_json::Value;
        match value {
            Value::Object(entries) => entries
                .into_iter()
                .filter(|(key, value)| !(key == "description" && value.is_string()))
                .map(|(key, value)| (key, without_descriptions(value)))
                .collect(),
            Value::Array(entries) => entries.into_iter().map(without_descriptions).collect(),
            other => other,
        }
    }

    /// Run with `UPDATE_FIXTURES=1` to write the file after the program changed.
    #[test]
    fn matches_the_schema_the_editor_is_tested_with() {
        let schema = without_descriptions(json_schema());
        if std::env::var_os("UPDATE_FIXTURES").is_some() {
            let path = concat!(env!("CARGO_MANIFEST_DIR"), "/fixtures/program_schema.json");
            let written = serde_json::to_string(&schema).expect("a schema");
            std::fs::write(path, written + "\n").expect("a writable fixture");
            return;
        }
        let fixture: serde_json::Value = serde_json::from_str(FIXTURE).expect("a JSON schema");
        assert!(
            schema == fixture,
            "the program changed: run the tests of this crate with UPDATE_FIXTURES=1"
        );
    }

    /// Otherwise a misspelt field is ignored, and what it holds is lost.
    #[test]
    fn refuses_unknown_fields_everywhere() {
        fn open_objects(value: &serde_json::Value, path: &str, found: &mut Vec<String>) {
            match value {
                serde_json::Value::Object(entries) => {
                    let closed = ["additionalProperties", "unevaluatedProperties"]
                        .iter()
                        .any(|key| entries.get(*key).is_some_and(|value| value == false));
                    if entries.contains_key("properties")
                        && entries.get("type").is_some_and(|value| value == "object")
                        && !closed
                    {
                        found.push(path.to_owned());
                    }
                    for (key, value) in entries {
                        open_objects(value, &format!("{path}/{key}"), found);
                    }
                }
                serde_json::Value::Array(items) => {
                    for (index, item) in items.iter().enumerate() {
                        open_objects(item, &format!("{path}/{index}"), found);
                    }
                }
                _ => {}
            }
        }
        let mut found = Vec::new();
        open_objects(&json_schema(), "", &mut found);
        assert!(found.is_empty(), "add deny_unknown_fields to {found:?}");
    }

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
