//! JavaScript behaviour the devices domain needs, for both its hooks and its logic.

use serde_json::Value;

/// `String(n)` for a finite double.
pub fn number_to_string(n: f64) -> String {
    if n == 0.0 {
        return "0".to_owned();
    }
    if n.is_nan() {
        return "NaN".to_owned();
    }
    let sign = if n < 0.0 { "-" } else { "" };
    if n.is_infinite() {
        return format!("{sign}Infinity");
    }
    let shortest = format!("{:e}", n.abs());
    let (mantissa, exponent) = shortest.split_once('e').expect("exponential format");
    let digits = mantissa.replace('.', "");
    let exponent: i32 = exponent.parse().expect("integral exponent");
    // The decimal point sits after `point` digits.
    let point = exponent + 1;
    let count = digits.len() as i32;
    if count <= point && point <= 21 {
        format!("{sign}{digits}{}", "0".repeat((point - count) as usize))
    } else if 0 < point && point <= 21 {
        let (whole, fraction) = digits.split_at(point as usize);
        format!("{sign}{whole}.{fraction}")
    } else if -6 < point && point <= 0 {
        format!("{sign}0.{}{digits}", "0".repeat(-point as usize))
    } else {
        let exponent_sign = if exponent < 0 { '-' } else { '+' };
        format!("{sign}{mantissa}e{exponent_sign}{}", exponent.abs())
    }
}

/// `JSON.stringify(value)`, keeping the order of object keys.
pub fn stringify(value: &Value) -> String {
    let mut out = String::new();
    write(value, &mut out);
    out
}

fn write(value: &Value, out: &mut String) {
    match value {
        Value::Number(number) => match number.as_f64() {
            Some(n) if n.is_finite() => out.push_str(&number_to_string(n)),
            _ => out.push_str("null"),
        },
        Value::Array(items) => {
            out.push('[');
            for (index, item) in items.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                write(item, out);
            }
            out.push(']');
        }
        Value::Object(fields) => {
            out.push('{');
            for (index, (key, item)) in fields.iter().enumerate() {
                if index > 0 {
                    out.push(',');
                }
                write(&Value::String(key.clone()), out);
                out.push(':');
                write(item, out);
            }
            out.push('}');
        }
        // serde_json escapes strings exactly as JSON.stringify does.
        scalar => out.push_str(&scalar.to_string()),
    }
}

/// `new TextEncoder().encode(JSON.stringify(value)).byteLength`.
pub fn json_bytes(value: &Value) -> usize {
    stringify(value).len()
}

/// `JSON.stringify(value).length`, in UTF-16 units.
pub fn json_units(value: &Value) -> usize {
    stringify(value).encode_utf16().count()
}

/// `decodeURIComponent`; `None` where JavaScript throws a `URIError`.
pub fn decode_uri_component(text: &str) -> Option<String> {
    let bytes = text.as_bytes();
    let hex = |index: usize| bytes.get(index).and_then(|b| (*b as char).to_digit(16));
    let mut out = Vec::with_capacity(bytes.len());
    let mut index = 0;
    while index < bytes.len() {
        if bytes[index] == b'%' {
            out.push((hex(index + 1)? * 16 + hex(index + 2)?) as u8);
            index += 3;
        } else {
            out.push(bytes[index]);
            index += 1;
        }
    }
    // A UTF-8 decoding error here can only come from the escapes; surrogates are refused too.
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn numbers_print_like_javascript() {
        for (number, text) in [
            (0.5, "0.5"),
            (-12.25, "-12.25"),
            (100.0, "100"),
            (1e-6, "0.000001"),
            (1.5e-7, "1.5e-7"),
            (1e21, "1e+21"),
            (123.456, "123.456"),
        ] {
            assert_eq!(number_to_string(number), text);
        }
    }
}
