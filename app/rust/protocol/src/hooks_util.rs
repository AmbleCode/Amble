//! JavaScript behaviour that more than one hook needs.

use serde_json::Value;

pub(crate) fn has_no_nul(value: &Value) -> bool {
    value.as_str().is_some_and(|text| !text.contains('\0'))
}

/// `Number.isInteger(value) ? String(value) : value`.
pub(crate) fn integer_to_string(value: Option<Value>) -> Result<Option<Value>, String> {
    let number = value.as_ref().and_then(Value::as_f64);
    Ok(match number {
        Some(n) if n.is_finite() && n.fract() == 0.0 => Some(Value::String(js_integer(n))),
        _ => value,
    })
}

/// `String(n)` for an integral double: shortest round-trip digits, exponent from 1e21.
fn js_integer(n: f64) -> String {
    if n == 0.0 {
        return "0".to_owned();
    }
    let shortest = format!("{:e}", n.abs());
    let (mantissa, exponent) = shortest.split_once('e').expect("exponential format");
    let digits = mantissa.replace('.', "");
    let exponent: usize = exponent.parse().expect("integral exponent");
    let sign = if n < 0.0 { "-" } else { "" };
    if exponent < 21 {
        format!("{sign}{digits:0<width$}", width = exponent + 1)
    } else {
        format!("{sign}{mantissa}e+{exponent}")
    }
}

#[cfg(test)]
mod tests {
    use super::js_integer;

    #[test]
    fn formats_like_javascript() {
        for (number, text) in [
            (0.0, "0"),
            (-0.0, "0"),
            (-42.0, "-42"),
            (1_152_921_504_606_846_976.0, "1152921504606847000"),
            (1e20, "100000000000000000000"),
            (1e21, "1e+21"),
            (-1.5e22, "-1.5e+22"),
        ] {
            assert_eq!(js_integer(number), text);
        }
    }
}
