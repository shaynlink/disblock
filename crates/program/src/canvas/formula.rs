//! The formulas of a canvas: `400 * progress(xp, goal)`.
//!
//! A formula only reads the arguments the canvas was given, so it always ends
//! and always has a result: text that is no number counts as 0, and so does a
//! division by 0. The editor evaluates the same language to draw its preview
//! (`web/src/canvas/formula.ts`); both are tested against
//! `fixtures/canvas_formulas.json`.

use std::iter::Peekable;
use std::str::Chars;

use thiserror::Error;

use crate::french::French;

pub(crate) const MAX_FORMULA_LEN: usize = 300;
const MAX_DEPTH: usize = 32;

/// What a formula works with. Yes and no are 1 and 0.
#[derive(Debug, Clone, PartialEq)]
pub enum FormulaValue {
    Number(f64),
    Text(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Error)]
pub enum FormulaError {
    #[error("the formula is empty")]
    Empty,
    #[error("formulas can have at most {MAX_FORMULA_LEN} characters")]
    TooLong,
    #[error("the formula nests too many parentheses")]
    TooDeep,
    #[error("unexpected `{0}`")]
    Unexpected(String),
    #[error("the formula stops too early")]
    UnexpectedEnd,
    #[error("`{0}` is not an argument of this image")]
    UnknownName(String),
    #[error("`{0}` is not a function")]
    UnknownFunction(String),
    #[error("`{0}` does not take {1} values")]
    WrongArity(&'static str, usize),
}

impl French for FormulaError {
    fn french(&self) -> String {
        match self {
            Self::Empty => "la formule est vide".to_owned(),
            Self::TooLong => {
                format!("une formule peut faire au plus {MAX_FORMULA_LEN} caractères")
            }
            Self::TooDeep => "la formule a trop de parenthèses imbriquées".to_owned(),
            Self::Unexpected(text) => format!("`{text}` n'est pas attendu ici"),
            Self::UnexpectedEnd => "la formule s'arrête trop tôt".to_owned(),
            Self::UnknownName(name) => format!("`{name}` n'est pas un argument de cette image"),
            Self::UnknownFunction(name) => format!("`{name}` n'est pas une fonction"),
            Self::WrongArity(name, count) => format!("`{name}` ne prend pas {count} valeurs"),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Operator {
    Add,
    Subtract,
    Multiply,
    Divide,
    Remainder,
    Less,
    LessOrEqual,
    Greater,
    GreaterOrEqual,
    Equal,
    Different,
    And,
    Or,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Function {
    Min,
    Max,
    Clamp,
    Round,
    Floor,
    Ceil,
    Abs,
    Sqrt,
    Pow,
    Sin,
    Cos,
    If,
    Progress,
    Length,
    Upper,
    Lower,
}

impl Function {
    fn named(name: &str) -> Option<Self> {
        Some(match name {
            "min" => Self::Min,
            "max" => Self::Max,
            "clamp" => Self::Clamp,
            "round" => Self::Round,
            "floor" => Self::Floor,
            "ceil" => Self::Ceil,
            "abs" => Self::Abs,
            "sqrt" => Self::Sqrt,
            "pow" => Self::Pow,
            "sin" => Self::Sin,
            "cos" => Self::Cos,
            "if" => Self::If,
            "progress" => Self::Progress,
            "length" => Self::Length,
            "upper" => Self::Upper,
            "lower" => Self::Lower,
            _ => return None,
        })
    }

    const fn name(self) -> &'static str {
        match self {
            Self::Min => "min",
            Self::Max => "max",
            Self::Clamp => "clamp",
            Self::Round => "round",
            Self::Floor => "floor",
            Self::Ceil => "ceil",
            Self::Abs => "abs",
            Self::Sqrt => "sqrt",
            Self::Pow => "pow",
            Self::Sin => "sin",
            Self::Cos => "cos",
            Self::If => "if",
            Self::Progress => "progress",
            Self::Length => "length",
            Self::Upper => "upper",
            Self::Lower => "lower",
        }
    }

    const fn takes(self, count: usize) -> bool {
        match self {
            Self::Min | Self::Max => count >= 1,
            Self::Clamp | Self::If => count == 3,
            Self::Round => count == 1 || count == 2,
            Self::Pow | Self::Progress => count == 2,
            Self::Floor
            | Self::Ceil
            | Self::Abs
            | Self::Sqrt
            | Self::Sin
            | Self::Cos
            | Self::Length
            | Self::Upper
            | Self::Lower => count == 1,
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Node {
    Number(f64),
    Text(String),
    Name(String),
    Negate(Box<Node>),
    Not(Box<Node>),
    Binary(Operator, Box<Node>, Box<Node>),
    Call(Function, Vec<Node>),
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Number(f64),
    Text(String),
    Name(String),
    Symbol(&'static str),
}

impl Token {
    fn describe(&self) -> String {
        match self {
            Self::Number(number) => format_number(*number),
            Self::Text(text) | Self::Name(text) => text.clone(),
            Self::Symbol(symbol) => (*symbol).to_owned(),
        }
    }
}

/// A formula that can be evaluated.
#[derive(Debug, Clone, PartialEq)]
pub struct Formula(Node);

impl Formula {
    /// Reads a formula.
    ///
    /// # Errors
    ///
    /// Returns what makes it unreadable.
    pub fn parse(source: &str) -> Result<Self, FormulaError> {
        if source.chars().count() > MAX_FORMULA_LEN {
            return Err(FormulaError::TooLong);
        }
        let tokens = tokens(source)?;
        if tokens.is_empty() {
            return Err(FormulaError::Empty);
        }
        let mut parser = Parser {
            tokens,
            at: 0,
            depth: 0,
        };
        let node = parser.choice()?;
        match parser.peek() {
            None => Ok(Self(node)),
            Some(token) => Err(FormulaError::Unexpected(token.describe())),
        }
    }

    /// The first name the formula reads that `known` refuses.
    pub(crate) fn unknown_name(&self, known: &impl Fn(&str) -> bool) -> Option<&str> {
        fn find<'a>(node: &'a Node, known: &impl Fn(&str) -> bool) -> Option<&'a str> {
            match node {
                Node::Number(_) | Node::Text(_) => None,
                Node::Name(name) => (!known(name)).then_some(name),
                Node::Negate(inner) | Node::Not(inner) => find(inner, known),
                Node::Binary(_, left, right) => find(left, known).or_else(|| find(right, known)),
                Node::Call(_, args) => args.iter().find_map(|arg| find(arg, known)),
            }
        }
        find(&self.0, known)
    }

    /// The result, with `value` giving what each name holds.
    pub fn evaluate(&self, value: &impl Fn(&str) -> Option<FormulaValue>) -> FormulaValue {
        evaluate(&self.0, value)
    }
}

fn tokens(source: &str) -> Result<Vec<Token>, FormulaError> {
    const PAIRS: [&str; 6] = ["<=", ">=", "==", "!=", "&&", "||"];
    const SINGLES: [(char, &str); 15] = [
        ('+', "+"),
        ('-', "-"),
        ('*', "*"),
        ('/', "/"),
        ('%', "%"),
        ('<', "<"),
        ('>', ">"),
        ('=', "=="),
        ('!', "!"),
        ('(', "("),
        (')', ")"),
        (',', ","),
        ('?', "?"),
        (':', ":"),
        ('×', "*"),
    ];

    let mut tokens = Vec::new();
    let mut chars = source.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
        } else if c.is_ascii_digit() || c == '.' {
            let digits = take_while(&mut chars, |c| c.is_ascii_digit() || c == '.');
            let number = digits
                .parse()
                .map_err(|_| FormulaError::Unexpected(digits.clone()))?;
            tokens.push(Token::Number(number));
        } else if c.is_ascii_alphabetic() || c == '_' {
            let name = take_while(&mut chars, |c| c.is_ascii_alphanumeric() || c == '_');
            tokens.push(match name.as_str() {
                "and" => Token::Symbol("&&"),
                "or" => Token::Symbol("||"),
                "not" => Token::Symbol("!"),
                _ => Token::Name(name),
            });
        } else if c == '\'' || c == '"' {
            chars.next();
            let text = take_while(&mut chars, |next| next != c);
            if chars.next().is_none() {
                return Err(FormulaError::UnexpectedEnd);
            }
            tokens.push(Token::Text(text));
        } else {
            chars.next();
            let pair = chars
                .peek()
                .and_then(|next| PAIRS.iter().find(|pair| pair.chars().eq([c, *next])));
            if let Some(pair) = pair {
                chars.next();
                tokens.push(Token::Symbol(pair));
            } else {
                let (_, symbol) = SINGLES
                    .iter()
                    .find(|(single, _)| *single == c)
                    .ok_or_else(|| FormulaError::Unexpected(c.to_string()))?;
                tokens.push(Token::Symbol(symbol));
            }
        }
    }
    Ok(tokens)
}

fn take_while(chars: &mut Peekable<Chars<'_>>, keep: impl Fn(char) -> bool) -> String {
    let mut taken = String::new();
    while let Some(c) = chars.next_if(|&c| keep(c)) {
        taken.push(c);
    }
    taken
}

struct Parser {
    tokens: Vec<Token>,
    at: usize,
    depth: usize,
}

/// Binary operators, from those evaluated last to those evaluated first.
const LEVELS: [&[(&str, Operator)]; 5] = [
    &[("||", Operator::Or)],
    &[("&&", Operator::And)],
    &[
        ("<=", Operator::LessOrEqual),
        (">=", Operator::GreaterOrEqual),
        ("<", Operator::Less),
        (">", Operator::Greater),
        ("==", Operator::Equal),
        ("!=", Operator::Different),
    ],
    &[("+", Operator::Add), ("-", Operator::Subtract)],
    &[
        ("*", Operator::Multiply),
        ("/", Operator::Divide),
        ("%", Operator::Remainder),
    ],
];

impl Parser {
    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.at)
    }

    fn take(&mut self, symbol: &str) -> bool {
        let found = matches!(self.peek(), Some(Token::Symbol(next)) if *next == symbol);
        self.at += usize::from(found);
        found
    }

    fn expect(&mut self, symbol: &str) -> Result<(), FormulaError> {
        if self.take(symbol) {
            return Ok(());
        }
        Err(self.unexpected())
    }

    fn unexpected(&self) -> FormulaError {
        self.peek().map_or(FormulaError::UnexpectedEnd, |token| {
            FormulaError::Unexpected(token.describe())
        })
    }

    /// `condition ? one : other`, or any simpler formula.
    fn choice(&mut self) -> Result<Node, FormulaError> {
        self.depth += 1;
        if self.depth > MAX_DEPTH {
            return Err(FormulaError::TooDeep);
        }
        let condition = self.binary(0)?;
        let node = if self.take("?") {
            let one = self.choice()?;
            self.expect(":")?;
            let other = self.choice()?;
            Node::Call(Function::If, vec![condition, one, other])
        } else {
            condition
        };
        self.depth -= 1;
        Ok(node)
    }

    fn binary(&mut self, level: usize) -> Result<Node, FormulaError> {
        let Some(operators) = LEVELS.get(level) else {
            return self.unary();
        };
        let mut left = self.binary(level + 1)?;
        while let Some((_, operator)) = operators.iter().find(|(symbol, _)| self.take(symbol)) {
            let right = self.binary(level + 1)?;
            left = Node::Binary(*operator, Box::new(left), Box::new(right));
        }
        Ok(left)
    }

    fn unary(&mut self) -> Result<Node, FormulaError> {
        self.depth += 1;
        if self.depth > MAX_DEPTH {
            return Err(FormulaError::TooDeep);
        }
        let node = if self.take("-") {
            Node::Negate(Box::new(self.unary()?))
        } else if self.take("!") {
            Node::Not(Box::new(self.unary()?))
        } else {
            self.primary()?
        };
        self.depth -= 1;
        Ok(node)
    }

    fn primary(&mut self) -> Result<Node, FormulaError> {
        if self.take("(") {
            let node = self.choice()?;
            self.expect(")")?;
            return Ok(node);
        }
        let node = match self.peek() {
            Some(Token::Number(number)) => Node::Number(*number),
            Some(Token::Text(text)) => Node::Text(text.clone()),
            Some(Token::Name(name)) => Node::Name(name.clone()),
            _ => return Err(self.unexpected()),
        };
        self.at += 1;
        match node {
            Node::Name(name) if self.take("(") => self.call(&name),
            node => Ok(node),
        }
    }

    fn call(&mut self, name: &str) -> Result<Node, FormulaError> {
        let function =
            Function::named(name).ok_or_else(|| FormulaError::UnknownFunction(name.to_owned()))?;
        let mut args = Vec::new();
        if !self.take(")") {
            loop {
                args.push(self.choice()?);
                if !self.take(",") {
                    break;
                }
            }
            self.expect(")")?;
        }
        if !function.takes(args.len()) {
            return Err(FormulaError::WrongArity(function.name(), args.len()));
        }
        Ok(Node::Call(function, args))
    }
}

/// The number a text stands for: digits, with a sign and a decimal point.
fn read_number(text: &str) -> Option<f64> {
    let text = text.trim();
    let digits = text.strip_prefix(['-', '+']).unwrap_or(text);
    let (whole, decimals) = digits.split_once('.').unwrap_or((digits, "0"));
    let numeric = |part: &str| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit());
    if !numeric(whole) || !numeric(decimals) {
        return None;
    }
    text.parse().ok()
}

impl FormulaValue {
    fn numeric(&self) -> Option<f64> {
        match self {
            Self::Number(number) => Some(*number),
            Self::Text(text) => read_number(text),
        }
    }

    /// The value as a number: 0 for a text that is none.
    #[must_use]
    pub fn number(&self) -> f64 {
        self.numeric().unwrap_or(0.0)
    }

    /// The value as it reads in a text.
    #[must_use]
    pub fn text(&self) -> String {
        match self {
            Self::Number(number) => format_number(*number),
            Self::Text(text) => text.clone(),
        }
    }

    pub(super) fn is_true(&self) -> bool {
        match self {
            Self::Number(number) => *number != 0.0,
            Self::Text(text) => !matches!(
                text.trim().to_lowercase().as_str(),
                "" | "0" | "false" | "no"
            ),
        }
    }
}

/// Rounds halves up, as the editor does.
fn round_to(number: f64, digits: f64) -> f64 {
    let scale = 10f64.powi(digits.clamp(0.0, 6.0) as i32);
    (number * scale + 0.5).floor() / scale
}

/// A number with at most two decimals.
fn format_number(number: f64) -> String {
    let rounded = round_to(number, 2.0);
    let text = format!("{rounded:.2}");
    let text = text.trim_end_matches('0').trim_end_matches('.');
    if text == "-0" { "0" } else { text }.to_owned()
}

const fn finite(number: f64) -> f64 {
    if number.is_finite() { number } else { 0.0 }
}

fn evaluate(node: &Node, value: &impl Fn(&str) -> Option<FormulaValue>) -> FormulaValue {
    let number = |number: f64| FormulaValue::Number(finite(number));
    let truth = |yes: bool| FormulaValue::Number(f64::from(u8::from(yes)));
    match node {
        Node::Number(constant) => number(*constant),
        Node::Text(text) => FormulaValue::Text(text.clone()),
        Node::Name(name) => value(name).unwrap_or_else(|| FormulaValue::Text(String::new())),
        Node::Negate(inner) => number(-evaluate(inner, value).number()),
        Node::Not(inner) => truth(!evaluate(inner, value).is_true()),
        Node::Binary(operator, left, right) => {
            let left = evaluate(left, value);
            let right = evaluate(right, value);
            let (a, b) = (left.number(), right.number());
            match operator {
                Operator::Add => match (left.numeric(), right.numeric()) {
                    (Some(a), Some(b)) => number(a + b),
                    _ => FormulaValue::Text(left.text() + &right.text()),
                },
                Operator::Subtract => number(a - b),
                Operator::Multiply => number(a * b),
                Operator::Divide => number(a / b),
                Operator::Remainder => number(a % b),
                Operator::Less => truth(a < b),
                Operator::LessOrEqual => truth(a <= b),
                Operator::Greater => truth(a > b),
                Operator::GreaterOrEqual => truth(a >= b),
                Operator::Equal => truth(same(&left, &right)),
                Operator::Different => truth(!same(&left, &right)),
                Operator::And => truth(left.is_true() && right.is_true()),
                Operator::Or => truth(left.is_true() || right.is_true()),
            }
        }
        Node::Call(Function::If, args) => {
            let chosen = if evaluate(&args[0], value).is_true() {
                &args[1]
            } else {
                &args[2]
            };
            evaluate(chosen, value)
        }
        Node::Call(function, args) => {
            let values: Vec<FormulaValue> = args.iter().map(|arg| evaluate(arg, value)).collect();
            let at = |index: usize| values.get(index).map_or(0.0, FormulaValue::number);
            let numbers = values.iter().map(FormulaValue::number);
            match function {
                Function::Min => number(numbers.fold(f64::INFINITY, f64::min)),
                Function::Max => number(numbers.fold(f64::NEG_INFINITY, f64::max)),
                Function::Clamp => number(at(0).min(at(2)).max(at(1))),
                Function::Round => number(round_to(at(0), at(1))),
                Function::Floor => number(at(0).floor()),
                Function::Ceil => number(at(0).ceil()),
                Function::Abs => number(at(0).abs()),
                Function::Sqrt => number(at(0).sqrt()),
                Function::Pow => number(at(0).powf(at(1))),
                Function::Sin => number(at(0).to_radians().sin()),
                Function::Cos => number(at(0).to_radians().cos()),
                Function::Progress => number(finite(at(0) / at(1)).clamp(0.0, 1.0)),
                Function::Length => number(values[0].text().chars().count() as f64),
                Function::Upper => FormulaValue::Text(values[0].text().to_uppercase()),
                Function::Lower => FormulaValue::Text(values[0].text().to_lowercase()),
                Function::If => unreachable!("evaluated above, to skip the other branch"),
            }
        }
    }
}

fn same(left: &FormulaValue, right: &FormulaValue) -> bool {
    match (left.numeric(), right.numeric()) {
        (Some(a), Some(b)) => a == b,
        _ => left.text() == right.text(),
    }
}

/// A piece of a template such as `Level {level}`.
pub(crate) enum Piece<'a> {
    Text(&'a str),
    Formula(&'a str),
}

/// Splits a template at its `{formulas}`. A brace that is never closed is text.
pub(crate) fn pieces(template: &str) -> Vec<Piece<'_>> {
    let mut pieces = Vec::new();
    let mut rest = template;
    while let Some(start) = rest.find('{') {
        let Some(length) = rest[start..].find('}') else {
            break;
        };
        pieces.push(Piece::Text(&rest[..start]));
        pieces.push(Piece::Formula(&rest[start + 1..start + length]));
        rest = &rest[start + length + 1..];
    }
    pieces.push(Piece::Text(rest));
    pieces
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use serde::Deserialize;

    use super::*;

    /// The web editor runs the same cases.
    const FIXTURE: &str = include_str!("../../fixtures/canvas_formulas.json");

    #[derive(Deserialize)]
    struct Fixture {
        args: BTreeMap<String, serde_json::Value>,
        results: Vec<(String, String)>,
        errors: Vec<(String, String)>,
    }

    #[test]
    fn matches_the_shared_fixtures() {
        let fixture: Fixture = serde_json::from_str(FIXTURE).expect("valid fixture");
        let value = |name: &str| {
            fixture.args.get(name).map(|value| match value {
                serde_json::Value::Number(number) => {
                    FormulaValue::Number(number.as_f64().expect("a number"))
                }
                other => FormulaValue::Text(other.as_str().expect("a text").to_owned()),
            })
        };
        for (source, expected) in &fixture.results {
            let formula = Formula::parse(source).unwrap_or_else(|e| panic!("{source}: {e}"));
            assert_eq!(&formula.evaluate(&value).text(), expected, "{source}");
        }
        for (source, expected) in &fixture.errors {
            let error = match Formula::parse(source) {
                Ok(formula) => {
                    let known = |name: &str| fixture.args.contains_key(name);
                    let name = formula.unknown_name(&known).unwrap_or_else(|| {
                        panic!("{source} should be refused");
                    });
                    FormulaError::UnknownName(name.to_owned())
                }
                Err(error) => error,
            };
            assert_eq!(&error.to_string(), expected, "{source}");
        }
    }

    #[test]
    fn refuses_formulas_that_nest_too_deep() {
        let nested = format!("{}1{}", "(".repeat(100), ")".repeat(100));
        assert_eq!(Formula::parse(&nested), Err(FormulaError::TooDeep));
        assert_eq!(Formula::parse(&"-".repeat(200)), Err(FormulaError::TooDeep));
        assert_eq!(Formula::parse(&"1".repeat(301)), Err(FormulaError::TooLong));
    }
}
