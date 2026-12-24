//! What the terminal shows.

use std::io::{self, Write};

use serde_json::Value;
use time::OffsetDateTime;
use time::macros::format_description;

/// `text` on one line, without the control characters that could move the
/// cursor or recolor the terminal: names and errors come from Discord members.
pub fn plain(text: &str) -> String {
    text.chars()
        .map(|c| if c.is_whitespace() { ' ' } else { c })
        .filter(|c| !c.is_control())
        .collect()
}

pub fn date(at: OffsetDateTime) -> String {
    at.to_offset(time::UtcOffset::UTC)
        .format(format_description!(
            "[year]-[month]-[day] [hour]:[minute]:[second]Z"
        ))
        .unwrap_or_else(|_| at.to_string())
}

pub fn json(out: &mut dyn Write, value: &Value) -> io::Result<()> {
    writeln!(out, "{value:#}")
}

/// Print rows in aligned columns; the last column is as long as it needs.
pub fn table<const N: usize>(
    out: &mut dyn Write,
    headers: [&str; N],
    rows: &[[String; N]],
) -> io::Result<()> {
    let rows: Vec<[String; N]> = rows
        .iter()
        .map(|row| row.each_ref().map(|cell| plain(cell)))
        .collect();
    let mut widths = headers.map(|header| header.chars().count());
    for row in &rows {
        for (width, cell) in widths.iter_mut().zip(row) {
            *width = (*width).max(cell.chars().count());
        }
    }
    let mut line = |cells: [&str; N]| -> io::Result<()> {
        let mut text = String::new();
        for (cell, width) in cells.into_iter().zip(widths) {
            text.push_str(&format!("{cell:<width$}  "));
        }
        writeln!(out, "{}", text.trim_end())
    };
    line(headers)?;
    for row in &rows {
        line(row.each_ref().map(String::as_str))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn aligns_columns_and_strips_terminal_controls() {
        let mut out = Vec::new();
        let rows = [
            ["1".to_owned(), "évil\u{1b}[31m\nbot".to_owned()],
            ["200".to_owned(), String::new()],
        ];
        table(&mut out, ["ID", "NAME"], &rows).expect("table");
        assert_eq!(
            String::from_utf8(out).expect("text"),
            "ID   NAME\n1    évil[31m bot\n200\n"
        );
    }
}
