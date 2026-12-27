use std::collections::BTreeMap;
use std::fmt;

use rust_decimal::Decimal;
use rust_decimal::prelude::ToPrimitive;
use serde::{Deserialize, Serialize};

/// A value held by a variable or computed by an expression.
///
/// Blocks are loosely typed, like spreadsheet cells: text that looks like a
/// number counts as that number, and every value can be shown in a message.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum Value {
    Null(()),
    Bool(bool),
    Number(i64),
    /// Exact base-10 number. It serializes as a JSON string to avoid losing
    /// precision when a workspace is opened in JavaScript.
    Decimal(Decimal),
    Text(String),
    List(Vec<Value>),
    Object(BTreeMap<String, Value>),
}

impl Default for Value {
    fn default() -> Self {
        Self::Text(String::new())
    }
}

impl Value {
    /// Roughly how many bytes of memory the value takes, everything inside included.
    #[must_use]
    pub fn size(&self) -> usize {
        size_of::<Self>()
            + match self {
                Self::Null(()) | Self::Bool(_) | Self::Number(_) | Self::Decimal(_) => 0,
                Self::Text(text) => text.len(),
                Self::List(items) => items.iter().map(Self::size).sum(),
                Self::Object(entries) => entries
                    .iter()
                    .map(|(key, value)| key.len() + value.size())
                    .sum(),
            }
    }

    /// The value as a whole number, if it is one or reads as one.
    #[must_use]
    pub fn as_number(&self) -> Option<i64> {
        match self {
            Self::Null(()) => None,
            Self::Number(number) => Some(*number),
            Self::Decimal(number) => number.to_i64(),
            Self::Bool(value) => Some(i64::from(*value)),
            Self::Text(text) => text.trim().parse().ok(),
            Self::List(_) | Self::Object(_) => None,
        }
    }

    /// The value as an exact decimal, if it is numeric or reads as one.
    #[must_use]
    pub fn as_decimal(&self) -> Option<Decimal> {
        match self {
            Self::Null(()) | Self::List(_) | Self::Object(_) => None,
            Self::Number(number) => Some(Decimal::from(*number)),
            Self::Decimal(number) => Some(*number),
            Self::Bool(value) => Some(Decimal::from(u8::from(*value))),
            Self::Text(text) => text.trim().parse().ok(),
        }
    }

    /// Whether the value counts as "yes": `true`, a non-zero number, or text
    /// other than empty, `0`, `false` and `no`.
    #[must_use]
    pub fn is_truthy(&self) -> bool {
        match self {
            Self::Null(()) => false,
            Self::Bool(value) => *value,
            Self::Number(number) => *number != 0,
            Self::Decimal(number) => !number.is_zero(),
            Self::Text(text) => {
                let text = text.trim();
                !(text.is_empty()
                    || text == "0"
                    || text.eq_ignore_ascii_case("false")
                    || text.eq_ignore_ascii_case("no"))
            }
            Self::List(items) => !items.is_empty(),
            Self::Object(entries) => !entries.is_empty(),
        }
    }

    /// Whether two values are the same to a reader: the number 5 and the text
    /// "5" are, as they come from a typed value and a split text. An empty text
    /// is not the same as no value.
    #[must_use]
    pub fn reads_as(&self, other: &Self) -> bool {
        if self == other {
            return true;
        }
        let plain = |value: &Self| {
            matches!(
                value,
                Self::Bool(_) | Self::Number(_) | Self::Decimal(_) | Self::Text(_)
            )
        };
        plain(self) && plain(other) && self.to_string() == other.to_string()
    }

    /// Read a nested field or list element via dot / bracket path (`a.b[0].c` or `a.b.0.c`).
    #[must_use]
    pub fn lookup_path(&self, path: &str) -> Self {
        let path = path.trim();
        let mut rest = path.strip_prefix('$').unwrap_or(path);
        let mut current = self;

        while !rest.is_empty() {
            if let Some(next) = rest.strip_prefix('.') {
                rest = next;
                if rest.is_empty() {
                    return Self::Null(());
                }
            }

            if let Some(next) = rest.strip_prefix('[') {
                let Some(end) = next.find(']') else {
                    return Self::Null(());
                };
                let Ok(index) = next[..end].parse::<usize>() else {
                    return Self::Null(());
                };
                current = match current {
                    Self::List(items) => match items.get(index) {
                        Some(item) => item,
                        None => return Self::Null(()),
                    },
                    _ => return Self::Null(()),
                };
                rest = &next[end + 1..];
                continue;
            }

            let end = rest.find(['.', '[']).unwrap_or(rest.len());
            if end == 0 {
                return Self::Null(());
            }
            let key = &rest[..end];
            current = match current {
                Self::Object(fields) => match fields.get(key) {
                    Some(field) => field,
                    None => return Self::Null(()),
                },
                Self::List(items) => match key.parse::<usize>().ok().and_then(|idx| items.get(idx))
                {
                    Some(item) => item,
                    None => return Self::Null(()),
                },
                _ => return Self::Null(()),
            };
            rest = &rest[end..];
        }

        current.clone()
    }
}

impl fmt::Display for Value {
    fn fmt(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Null(()) => formatter.write_str(""),
            Self::Bool(true) => formatter.write_str("yes"),
            Self::Bool(false) => formatter.write_str("no"),
            Self::Number(number) => write!(formatter, "{number}"),
            Self::Decimal(number) => write!(formatter, "{}", number.normalize()),
            Self::Text(text) => formatter.write_str(text),
            Self::List(items) => serde_json::to_string(items)
                .map_err(|_| fmt::Error)
                .and_then(|json| formatter.write_str(&json)),
            Self::Object(entries) => serde_json::to_string(entries)
                .map_err(|_| fmt::Error)
                .and_then(|json| formatter.write_str(&json)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_between_kinds() {
        assert_eq!(Value::Text(" 42 ".to_owned()).as_number(), Some(42));
        assert_eq!(Value::Text("abc".to_owned()).as_number(), None);
        assert_eq!(Value::Bool(true).as_number(), Some(1));
        assert!(!Value::Text("No".to_owned()).is_truthy());
        assert!(Value::Text("ok".to_owned()).is_truthy());
        assert_eq!(Value::Bool(false).to_string(), "no");
    }

    #[test]
    fn typed_and_split_values_read_the_same() {
        let text = |value: &str| Value::Text(value.to_owned());
        assert!(Value::Number(5).reads_as(&text("5")));
        assert!(Value::Decimal("5.0".parse().unwrap()).reads_as(&Value::Number(5)));
        assert!(!Value::Number(5).reads_as(&text("05")));
        assert!(!Value::Null(()).reads_as(&text("")));
        assert!(!Value::List(Vec::new()).reads_as(&text("[]")));
    }

    #[test]
    fn stores_as_plain_json() {
        assert_eq!(serde_json::to_string(&Value::Number(3)).unwrap(), "3");
        assert_eq!(
            serde_json::from_str::<Value>("\"hi\"").unwrap(),
            Value::Text("hi".to_owned())
        );
        assert_eq!(
            serde_json::from_str::<Value>("true").unwrap(),
            Value::Bool(true)
        );
    }

    #[test]
    fn supports_native_collections_and_exact_decimals() {
        let decimal = Value::Decimal("12.50".parse().unwrap());
        assert_eq!(decimal.as_decimal().unwrap().to_string(), "12.50");
        assert_eq!(decimal.to_string(), "12.5");

        let list = Value::List(vec![Value::Number(1), Value::Text("two".to_owned())]);
        assert_eq!(list.to_string(), r#"[1,"two"]"#);
        assert!(list.is_truthy());
        assert!(!Value::Object(BTreeMap::new()).is_truthy());
    }
}
