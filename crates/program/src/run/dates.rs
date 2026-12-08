//! Timestamps: parsing, parts, boundaries and formatting, in UTC or a time zone.

use time::format_description::well_known::Rfc3339;
use time::{Date, Month, OffsetDateTime, Time, format_description};
use time_tz::{OffsetDateTimeExt, PrimitiveDateTimeExt, TimeZone, timezones};

use crate::model::{DateFormat, DatePart, DateUnit, TimestampStyle};
use crate::value::Value;

use super::RunError;
use super::values::number;

pub(super) const fn timestamp_style_code(style: TimestampStyle) -> char {
    match style {
        TimestampStyle::Relative => 'R',
        TimestampStyle::ShortTime => 't',
        TimestampStyle::LongTime => 'T',
        TimestampStyle::ShortDate => 'd',
        TimestampStyle::LongDate => 'D',
        TimestampStyle::ShortDateTime => 'f',
        TimestampStyle::LongDateTime => 'F',
    }
}

pub(super) const fn date_unit_seconds(unit: DateUnit) -> i64 {
    match unit {
        DateUnit::Seconds => 1,
        DateUnit::Minutes => 60,
        DateUnit::Hours => 60 * 60,
        DateUnit::Days => 24 * 60 * 60,
    }
}

pub(super) fn validate_timestamp(timestamp: i64) -> Result<OffsetDateTime, RunError> {
    OffsetDateTime::from_unix_timestamp(timestamp).map_err(|_| RunError::InvalidTimestamp)
}

pub(super) fn timestamp_value(value: &Value) -> Result<i64, RunError> {
    validate_timestamp(number(value)?).map(|timestamp| timestamp.unix_timestamp())
}

pub(super) fn parse_iso_timestamp(value: &str) -> Result<i64, RunError> {
    let value = value.trim();
    if let Ok(timestamp) = OffsetDateTime::parse(value, &Rfc3339) {
        return Ok(timestamp.unix_timestamp());
    }
    let format = format_description::parse_borrowed::<3>("[year]-[month]-[day]")
        .map_err(|_| RunError::InvalidIsoDate)?;
    Date::parse(value, &format)
        .map(|date| date.with_time(Time::MIDNIGHT).assume_utc().unix_timestamp())
        .map_err(|_| RunError::InvalidIsoDate)
}

pub(super) fn timestamp_from_parts(
    year: i64,
    month: i64,
    day: i64,
    hour: i64,
    minute: i64,
    second: i64,
) -> Result<i64, RunError> {
    Ok(
        date_time_from_parts(year, month, day, hour, minute, second)?
            .assume_utc()
            .unix_timestamp(),
    )
}

pub(super) fn timestamp_from_parts_in_timezone(
    year: i64,
    month: i64,
    day: i64,
    hour: i64,
    minute: i64,
    second: i64,
    timezone: &str,
) -> Result<i64, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    date_time_from_parts(year, month, day, hour, minute, second)?
        // An autumn overlap deterministically uses the earlier instant.
        .assume_timezone(tz)
        .take_first()
        .map(|date_time| date_time.unix_timestamp())
        .ok_or(RunError::NonexistentLocalDateTime)
}

pub(super) fn date_time_from_parts(
    year: i64,
    month: i64,
    day: i64,
    hour: i64,
    minute: i64,
    second: i64,
) -> Result<time::PrimitiveDateTime, RunError> {
    let year = i32::try_from(year).map_err(|_| RunError::InvalidDateParts)?;
    let month = u8::try_from(month)
        .ok()
        .and_then(|month| Month::try_from(month).ok())
        .ok_or(RunError::InvalidDateParts)?;
    let day = u8::try_from(day).map_err(|_| RunError::InvalidDateParts)?;
    let hour = u8::try_from(hour).map_err(|_| RunError::InvalidDateParts)?;
    let minute = u8::try_from(minute).map_err(|_| RunError::InvalidDateParts)?;
    let second = u8::try_from(second).map_err(|_| RunError::InvalidDateParts)?;
    Date::from_calendar_date(year, month, day)
        .and_then(|date| Time::from_hms(hour, minute, second).map(|time| date.with_time(time)))
        .map_err(|_| RunError::InvalidDateParts)
}

pub(super) fn date_part(timestamp: i64, part: DatePart) -> Result<i64, RunError> {
    date_part_from_datetime(validate_timestamp(timestamp)?, part)
}

pub(super) fn date_part_in_timezone(
    timestamp: i64,
    timezone: &str,
    part: DatePart,
) -> Result<i64, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    date_part_from_datetime(validate_timestamp(timestamp)?.to_timezone(tz), part)
}

pub(super) fn date_part_from_datetime(
    date: OffsetDateTime,
    part: DatePart,
) -> Result<i64, RunError> {
    Ok(match part {
        DatePart::Day => i64::from(date.day()),
        DatePart::Month => i64::from(u8::from(date.month())),
        DatePart::Year => i64::from(date.year()),
        DatePart::Hour => i64::from(date.hour()),
        DatePart::Minute => i64::from(date.minute()),
        DatePart::Weekday => i64::from(date.weekday().number_from_monday()),
    })
}

pub(super) fn date_boundary(timestamp: i64, end: bool) -> Result<i64, RunError> {
    let date = validate_timestamp(timestamp)?.date();
    let time = if end {
        Time::from_hms(23, 59, 59).map_err(|_| RunError::InvalidTimestamp)?
    } else {
        Time::MIDNIGHT
    };
    Ok(date.with_time(time).assume_utc().unix_timestamp())
}

pub(super) fn date_boundary_in_timezone(
    timestamp: i64,
    timezone: &str,
    end: bool,
) -> Result<i64, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    let date = validate_timestamp(timestamp)?.to_timezone(tz).date();
    let time = if end {
        Time::from_hms(23, 59, 59).map_err(|_| RunError::InvalidTimestamp)?
    } else {
        Time::MIDNIGHT
    };
    let local = date.with_time(time);
    let boundary = if end {
        local.assume_timezone(tz).take_second()
    } else {
        local.assume_timezone(tz).take_first()
    }
    .ok_or(RunError::InvalidTimestamp)?;
    Ok(boundary.unix_timestamp())
}

pub(super) fn format_timestamp(timestamp: i64, format: DateFormat) -> Result<String, RunError> {
    let date = validate_timestamp(timestamp)?;
    format_offset_timestamp(date, format)
}

pub(super) fn format_timestamp_at_offset(
    timestamp: i64,
    offset_minutes: i64,
    format: DateFormat,
) -> Result<String, RunError> {
    if !(-14 * 60..=14 * 60).contains(&offset_minutes) {
        return Err(RunError::InvalidUtcOffset);
    }
    let offset_seconds =
        i32::try_from(offset_minutes * 60).map_err(|_| RunError::InvalidUtcOffset)?;
    let offset = time::UtcOffset::from_whole_seconds(offset_seconds)
        .map_err(|_| RunError::InvalidUtcOffset)?;
    format_offset_timestamp(validate_timestamp(timestamp)?.to_offset(offset), format)
}

pub(super) fn format_timestamp_in_timezone(
    timestamp: i64,
    timezone: &str,
    format: DateFormat,
) -> Result<String, RunError> {
    let timezone = timezone.trim();
    let tz = timezones::get_by_name(timezone)
        .filter(|tz| tz.name() == timezone)
        .ok_or_else(|| RunError::InvalidTimezone(timezone.to_owned()))?;
    format_offset_timestamp(validate_timestamp(timestamp)?.to_timezone(tz), format)
}

pub(super) fn format_offset_timestamp(
    date: OffsetDateTime,
    format: DateFormat,
) -> Result<String, RunError> {
    let month = u8::from(date.month());
    let offset = date.offset();
    let offset_minutes = offset.whole_minutes();
    let offset_sign = if offset_minutes < 0 { '-' } else { '+' };
    let offset_minutes = offset_minutes.unsigned_abs();
    let offset_label = if offset_minutes == 0 {
        "UTC".to_owned()
    } else {
        format!(
            "UTC{offset_sign}{:02}:{:02}",
            offset_minutes / 60,
            offset_minutes % 60
        )
    };
    let time_offset_label = if offset_minutes == 0 {
        "Z".to_owned()
    } else {
        format!(
            "{offset_sign}{:02}:{:02}",
            offset_minutes / 60,
            offset_minutes % 60
        )
    };
    Ok(match format {
        DateFormat::Iso => date
            .format(&Rfc3339)
            .map_err(|_| RunError::InvalidTimestamp)?,
        DateFormat::Date => format!("{:04}-{:02}-{:02}", date.year(), month, date.day()),
        DateFormat::Time => format!(
            "{:02}:{:02}:{:02}{time_offset_label}",
            date.hour(),
            date.minute(),
            date.second()
        ),
        DateFormat::DateTime => format!(
            "{:04}-{:02}-{:02} {:02}:{:02}:{:02} {offset_label}",
            date.year(),
            month,
            date.day(),
            date.hour(),
            date.minute(),
            date.second()
        ),
    })
}
