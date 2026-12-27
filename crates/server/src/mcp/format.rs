//! The program format, in the pieces an assistant asks for: the whole schema
//! would fill much of its memory.

use std::collections::{BTreeMap, VecDeque};
use std::fmt::Write as _;
use std::sync::LazyLock;

use disblock_program::{PLACEHOLDERS, PROGRAM_VERSION, json_schema};
use serde_json::{Map, Value, json};

/// The families of blocks: how the overview calls them and their definition.
const FAMILIES: [(&str, &str); 3] = [
    ("Triggers", "Trigger"),
    ("Actions", "Statement"),
    ("Expressions", "Expr"),
];
const REFERENCE: &str = "#/$defs/";

static SCHEMA: LazyLock<Value> = LazyLock::new(json_schema);
static OVERVIEW: LazyLock<String> = LazyLock::new(write_overview);

fn definitions() -> &'static Map<String, Value> {
    static EMPTY: LazyLock<Map<String, Value>> = LazyLock::new(Map::new);
    SCHEMA["$defs"].as_object().unwrap_or(&EMPTY)
}

/// The kinds of block of a definition, with their name.
fn variants(definition: &Value) -> impl Iterator<Item = (&str, &Value)> {
    definition["oneOf"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|variant| Some((variant["properties"]["type"]["const"].as_str()?, variant)))
}

/// Everything a program may contain, by name.
pub fn overview() -> &'static str {
    &OVERVIEW
}

fn write_overview() -> String {
    let mut text = format!(
        "Program format, version {PROGRAM_VERSION}. A program is a JSON object:\n\
         {{\"handlers\": [{{\"trigger\": TRIGGER, \"actions\": [ACTION, …]}}], \
         \"subflows\": [{{\"name\": …, \"parameters\": [NAME, …], \"actions\": [ACTION, …]}}]}}\n\n\
         A trigger, an action or an expression is an object whose `type` is one of the names \
         below. Unknown fields are refused, and Discord IDs are strings. Ask for the names you \
         need to get their fields.\n"
    );
    for (title, family) in FAMILIES {
        let _ = write!(text, "\n## {title}\n");
        for (name, variant) in definitions().get(family).into_iter().flat_map(variants) {
            match variant["description"].as_str() {
                Some(description) => {
                    let words: Vec<&str> = description.split_whitespace().collect();
                    let _ = writeln!(text, "- {name}: {}", words.join(" "));
                }
                None => {
                    let _ = writeln!(text, "- {name}");
                }
            }
        }
    }
    text.push_str(
        "\n## Placeholders\nTexts replace these, and leave the others as written. Saved values are \
         read with their scope: {var:NAME} for this run, {bot:NAME}, {guild:NAME}, \
         {channel:NAME}, {member:NAME}, {user:NAME} and {message:NAME}.\n",
    );
    for (when, names) in PLACEHOLDERS {
        let _ = writeln!(text, "- {when}: {{{}}}", names.join("}, {"));
    }
    text
}

/// The exact schema of each name, with the definitions they rely on. The three
/// families are left out of those: they are asked for by name. An error is the
/// first name that does not exist.
pub fn describe(names: &[String]) -> Result<Value, String> {
    let mut found = BTreeMap::new();
    for name in names {
        let before = found.len();
        for (family, definition) in definitions() {
            if family == name {
                found.insert(family.clone(), summary(family, definition));
            }
            for (kind, variant) in variants(definition) {
                if kind == name || name.split_once('.') == Some((family.as_str(), kind)) {
                    found.insert(format!("{family}.{kind}"), variant.clone());
                }
            }
        }
        let known = found
            .keys()
            .any(|key| key == name || key.split_once('.').is_some_and(|(_, kind)| kind == name));
        if found.len() == before && !known {
            return Err(format!("`{name}`"));
        }
    }

    let mut used = BTreeMap::new();
    let mut waiting: VecDeque<&Value> = found.values().collect();
    while let Some(value) = waiting.pop_front() {
        match value {
            Value::Object(fields) => {
                let target = fields
                    .get("$ref")
                    .and_then(Value::as_str)
                    .and_then(|reference| reference.strip_prefix(REFERENCE));
                if let Some(target) = target
                    && !is_family(target)
                    && !found.contains_key(target)
                    && !used.contains_key(target)
                    && let Some(definition) = definitions().get(target)
                {
                    used.insert(target, definition);
                    waiting.push_back(definition);
                }
                waiting.extend(fields.values());
            }
            Value::Array(items) => waiting.extend(items),
            _ => {}
        }
    }
    let used: BTreeMap<&str, &Value> = used;
    Ok(json!({ "described": found, "$defs": used }))
}

fn is_family(name: &str) -> bool {
    FAMILIES.iter().any(|(_, family)| *family == name)
}

/// A family is as large as the rest of the format together: name its kinds.
fn summary(name: &str, definition: &Value) -> Value {
    if is_family(name) {
        json!({
            "description": definition["description"],
            "types": variants(definition).map(|(kind, _)| kind).collect::<Vec<_>>(),
        })
    } else {
        definition.clone()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn names(names: &[&str]) -> Vec<String> {
        names.iter().map(|name| (*name).to_owned()).collect()
    }

    #[test]
    fn the_overview_names_every_block_and_stays_short() {
        let overview = overview();
        for line in [
            "- slash_command: A slash command",
            "- reply: Answer the command",
            "- compare\n",
            "{option.NAME}",
        ] {
            assert!(overview.contains(line), "{line}");
        }
        assert!(overview.len() < 40_000, "{}", overview.len());
    }

    #[test]
    fn describes_a_block_with_what_it_relies_on() {
        let answer = describe(&names(&["reply", "if"])).expect("known names");
        let reply = &answer["described"]["Statement.reply"];
        assert_eq!(reply["properties"]["type"]["const"], "reply");
        for used in ["EmbedSpec", "EmbedFieldSpec", "ComponentRow", "ButtonSpec"] {
            assert!(answer["$defs"][used].is_object(), "{used}");
        }
        // Actions and expressions contain one another: they are asked by name.
        assert!(answer["described"]["Statement.if"].is_object());
        assert!(answer["$defs"].get("Statement").is_none());
        assert!(answer["$defs"].get("Expr").is_none());
    }

    #[test]
    fn describes_a_definition_a_family_and_refuses_the_rest() {
        let answer = describe(&names(&["EmbedSpec", "Trigger", "Statement.wait", "wait"]))
            .expect("known names");
        assert!(answer["described"]["EmbedSpec"]["properties"].is_object());
        assert!(
            answer["described"]["Trigger"]["types"]
                .as_array()
                .is_some_and(|types| types.contains(&json!("slash_command")))
        );
        assert!(answer["described"]["Statement.wait"].is_object());
        assert_eq!(
            describe(&names(&["reply", "teleport"])),
            Err("`teleport`".to_owned())
        );
    }
}
