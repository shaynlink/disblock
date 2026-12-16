//! Conversions and arithmetic on runtime values: lists, objects, CSV, numbers
//! and comparisons.

use std::cmp::Ordering;
use std::collections::BTreeMap;

use rust_decimal::Decimal;
use rust_decimal::prelude::ToPrimitive;

use crate::compile::MAX_LIST_ITEMS;
use crate::model::{CompareOp, MathOp, NumberBinaryOp, NumberUnaryOp};
use crate::template::MAX_MESSAGE_LEN;
use crate::value::Value;

use super::text::truncate_chars;
use super::{Random, RunError};

pub(super) fn split_list(raw: &str, separator: &str) -> Vec<String> {
    raw.split(separator)
        .map(|item| item.trim().to_owned())
        .filter(|item| !item.is_empty())
        .collect()
}

pub(super) fn variable_name(value: Value) -> Result<String, RunError> {
    let name = value.to_string();
    let valid = !name.is_empty()
        && name.len() <= 32
        && name
            .bytes()
            .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'_');
    if valid {
        Ok(name)
    } else {
        Err(RunError::InvalidVariableName(name))
    }
}

pub(super) fn native_list(value: Value) -> Vec<Value> {
    match value {
        Value::List(items) => items,
        _ => Vec::new(),
    }
}

pub(super) fn native_object(value: Value) -> BTreeMap<String, Value> {
    match value {
        Value::Object(entries) => entries,
        _ => BTreeMap::new(),
    }
}

pub(super) fn scoreboard(value: Value, limit: u16) -> Value {
    let mut scores: Vec<(String, i64)> = native_object(value)
        .into_iter()
        .filter_map(|(id, score)| score.as_number().map(|score| (id, score)))
        .collect();
    scores.sort_unstable_by(|(left_id, left_score), (right_id, right_score)| {
        right_score
            .cmp(left_score)
            .then_with(|| left_id.cmp(right_id))
    });
    Value::List(
        scores
            .into_iter()
            .take(usize::from(limit))
            .enumerate()
            .map(|(index, (id, score))| {
                Value::Object(BTreeMap::from([
                    ("id".to_owned(), Value::Text(id)),
                    ("score".to_owned(), Value::Number(score)),
                    ("rank".to_owned(), Value::Number((index + 1) as i64)),
                ]))
            })
            .collect(),
    )
}

/// Read a value by a deliberately small JSON path: `profile.name`,
/// `items[0]`, or `$`-prefixed variants. Invalid paths and missing values are
/// represented as null so a program can safely compose a fallback with
/// `coalesce`.
pub(super) fn json_path(value: &Value, path: &str) -> Value {
    value.lookup_path(path)
}

pub(super) fn value_type_name(value: &Value) -> &'static str {
    match value {
        Value::Null(()) => "null",
        Value::Bool(_) => "boolean",
        Value::Number(_) => "integer",
        Value::Decimal(_) => "decimal",
        Value::Text(_) => "text",
        Value::List(_) => "list",
        Value::Object(_) => "object",
    }
}

pub(super) fn value_length(value: &Value) -> i64 {
    let length = match value {
        Value::Text(text) => text.chars().count(),
        Value::List(items) => items.len(),
        Value::Object(fields) => fields.len(),
        Value::Null(()) | Value::Bool(_) | Value::Number(_) | Value::Decimal(_) => 0,
    };
    i64::try_from(length).unwrap_or(i64::MAX)
}

pub(super) fn native_index(index: i64) -> usize {
    usize::try_from(index.max(0)).unwrap_or(usize::MAX)
}

pub(super) fn join_list(items: &[String], separator: &str) -> String {
    let glue = if separator == "," { ", " } else { separator };
    truncate_chars(&items.join(glue), MAX_MESSAGE_LEN)
}

pub(super) fn parse_csv(value: &str) -> Vec<String> {
    let mut values = Vec::new();
    let mut current = String::new();
    let mut quoted = false;
    let mut chars = value.chars().peekable();
    let mut ended_with_record_break = false;

    while let Some(character) = chars.next() {
        match character {
            '"' if quoted && chars.peek() == Some(&'"') => {
                current.push('"');
                chars.next();
                ended_with_record_break = false;
            }
            '"' if quoted => {
                quoted = false;
                ended_with_record_break = false;
            }
            '"' if current.is_empty() => {
                quoted = true;
                ended_with_record_break = false;
            }
            ',' if !quoted => {
                values.push(std::mem::take(&mut current));
                ended_with_record_break = false;
            }
            '\r' if !quoted => {
                if chars.peek() == Some(&'\n') {
                    chars.next();
                }
                values.push(std::mem::take(&mut current));
                ended_with_record_break = true;
            }
            '\n' if !quoted => {
                values.push(std::mem::take(&mut current));
                ended_with_record_break = true;
            }
            _ => {
                current.push(character);
                ended_with_record_break = false;
            }
        }
    }

    if !ended_with_record_break || !current.is_empty() || values.is_empty() {
        values.push(current);
    }
    values.truncate(MAX_LIST_ITEMS);
    values
}

pub(super) fn stringify_csv(values: impl IntoIterator<Item = String>) -> String {
    values
        .into_iter()
        .map(|value| {
            if value.contains(',')
                || value.contains('"')
                || value.contains('\r')
                || value.contains('\n')
            {
                format!("\"{}\"", value.replace('"', "\"\""))
            } else {
                value
            }
        })
        .collect::<Vec<_>>()
        .join(",")
}

pub(super) fn item_matches(entry: &str, target: &str, case_sensitive: bool) -> bool {
    if case_sensitive {
        entry == target
    } else {
        entry.eq_ignore_ascii_case(target)
    }
}

/// Unset variables and empty texts count as 0, so counters just work.
pub(super) fn number(value: &Value) -> Result<i64, RunError> {
    match value {
        Value::Text(text) if text.trim().is_empty() => Ok(0),
        _ => value
            .as_number()
            .ok_or_else(|| RunError::NotANumber(value.to_string())),
    }
}

/// Whole numbers stay whole, so `7 / 2` is 3. With a decimal such as `1.5` on
/// either side, the calculation is an exact decimal one.
pub(super) fn math(op: MathOp, left: &Value, right: &Value) -> Result<Value, RunError> {
    let (exact_left, exact_right) = (decimal(left)?, decimal(right)?);
    if matches!(op, MathOp::Divide | MathOp::Modulo) && exact_right.is_zero() {
        return Err(RunError::DivisionByZero);
    }
    if exact_left.is_integer() && exact_right.is_integer() {
        let (left, right) = (number(left)?, number(right)?);
        let result = match op {
            MathOp::Add => left.checked_add(right),
            MathOp::Subtract => left.checked_sub(right),
            MathOp::Multiply => left.checked_mul(right),
            MathOp::Divide => left.checked_div(right),
            MathOp::Modulo => left.checked_rem(right),
        };
        return result.map(Value::Number).ok_or(RunError::Overflow);
    }
    let result = match op {
        MathOp::Add => exact_left.checked_add(exact_right),
        MathOp::Subtract => exact_left.checked_sub(exact_right),
        MathOp::Multiply => exact_left.checked_mul(exact_right),
        MathOp::Divide => exact_left.checked_div(exact_right),
        MathOp::Modulo => exact_left.checked_rem(exact_right),
    };
    result.map(Value::Decimal).ok_or(RunError::Overflow)
}

pub(super) fn decimal(value: &Value) -> Result<Decimal, RunError> {
    match value {
        Value::Text(text) if text.trim().is_empty() => Ok(Decimal::ZERO),
        _ => value
            .as_decimal()
            .ok_or_else(|| RunError::NotANumber(value.to_string())),
    }
}

pub(super) fn number_unary(op: NumberUnaryOp, value: Decimal) -> Result<Decimal, RunError> {
    match op {
        NumberUnaryOp::Abs => Ok(value.abs()),
        NumberUnaryOp::Round => Ok(value.round()),
        NumberUnaryOp::Floor => Ok(value.floor()),
        NumberUnaryOp::Ceil => Ok(value.ceil()),
        NumberUnaryOp::Sqrt | NumberUnaryOp::Log => {
            let raw = value.to_f64().ok_or(RunError::InvalidNumericOperation)?;
            let result = match op {
                NumberUnaryOp::Sqrt if raw >= 0.0 => raw.sqrt(),
                NumberUnaryOp::Log if raw > 0.0 => raw.ln(),
                _ => return Err(RunError::InvalidNumericOperation),
            };
            Decimal::from_f64_retain(result).ok_or(RunError::Overflow)
        }
    }
}

pub(super) fn number_binary(
    op: NumberBinaryOp,
    left: Decimal,
    right: Decimal,
) -> Result<Decimal, RunError> {
    match op {
        NumberBinaryOp::Min => Ok(left.min(right)),
        NumberBinaryOp::Max => Ok(left.max(right)),
        NumberBinaryOp::Percentage => {
            if right.is_zero() {
                return Err(RunError::DivisionByZero);
            }
            Ok(left * Decimal::ONE_HUNDRED / right)
        }
        NumberBinaryOp::PercentOf => Ok(left * right / Decimal::ONE_HUNDRED),
        NumberBinaryOp::Power => {
            let base = left.to_f64().ok_or(RunError::InvalidNumericOperation)?;
            let exponent = right.to_f64().ok_or(RunError::InvalidNumericOperation)?;
            Decimal::from_f64_retain(base.powf(exponent)).ok_or(RunError::Overflow)
        }
    }
}

pub(super) fn generate_uuid_v4(random: &mut impl Random) -> String {
    let mut bytes = [0_u8; 16];
    for byte in &mut bytes {
        *byte = random.between(0, 255) as u8;
    }
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    format!(
        "{:02x}{:02x}{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}-{:02x}{:02x}{:02x}{:02x}{:02x}{:02x}",
        bytes[0],
        bytes[1],
        bytes[2],
        bytes[3],
        bytes[4],
        bytes[5],
        bytes[6],
        bytes[7],
        bytes[8],
        bytes[9],
        bytes[10],
        bytes[11],
        bytes[12],
        bytes[13],
        bytes[14],
        bytes[15],
    )
}

pub(super) fn format_number(value: Decimal, decimals: u32) -> String {
    let rounded = value.round_dp(decimals);
    let negative = rounded.is_sign_negative();
    let rendered = rounded.abs().to_string();
    let (integer, fraction) = rendered.split_once('.').unwrap_or((&rendered, ""));
    let mut grouped = String::with_capacity(integer.len() + integer.len() / 3 + 1);
    for (index, character) in integer.chars().enumerate() {
        if index > 0 && (integer.len() - index).is_multiple_of(3) {
            grouped.push(',');
        }
        grouped.push(character);
    }
    if negative {
        grouped.insert(0, '-');
    }
    if decimals == 0 {
        return grouped;
    }
    let mut fraction = fraction.to_owned();
    fraction.truncate(decimals as usize);
    while fraction.len() < decimals as usize {
        fraction.push('0');
    }
    format!("{grouped}.{fraction}")
}

/// Equality compares numbers when both sides read as numbers, text otherwise.
/// Ordering needs numbers. `contains` ignores case.
pub(super) fn compare(op: CompareOp, left: &Value, right: &Value) -> Result<bool, RunError> {
    let numbers = left.as_decimal().zip(right.as_decimal());
    Ok(match op {
        CompareOp::Equal | CompareOp::NotEqual => {
            let equal = match numbers {
                Some((left, right)) => left == right,
                None => left.to_string() == right.to_string(),
            };
            equal == (op == CompareOp::Equal)
        }
        CompareOp::Contains => left
            .to_string()
            .to_lowercase()
            .contains(&right.to_string().to_lowercase()),
        CompareOp::StartsWith => left
            .to_string()
            .to_lowercase()
            .starts_with(&right.to_string().to_lowercase()),
        CompareOp::EndsWith => left
            .to_string()
            .to_lowercase()
            .ends_with(&right.to_string().to_lowercase()),
        CompareOp::Less
        | CompareOp::LessOrEqual
        | CompareOp::Greater
        | CompareOp::GreaterOrEqual => {
            let ordering = decimal(left)?.cmp(&decimal(right)?);
            match op {
                CompareOp::Less => ordering == Ordering::Less,
                CompareOp::LessOrEqual => ordering != Ordering::Greater,
                CompareOp::Greater => ordering == Ordering::Greater,
                _ => ordering != Ordering::Less,
            }
        }
    })
}
