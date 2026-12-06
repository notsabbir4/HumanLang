//! HumanLang numbers.
//!
//! * whole numbers: `Int` (i64, fast) and `Big` (any size, never overflows, like Python's ints)
//! * everything else: exact decimals `Dec` (an i128 times a power of ten, up to 38 digits), so 0.1 + 0.2 is 0.3
//!
//! A number is always kept in its simplest form: 5.0 is Int(5), 2.50 is Dec(2.5).
use crate::bigint::BigInt;
use crate::value::{Dec, Value};
use std::cmp::Ordering;
use std::rc::Rc;

pub const MAX_DIGITS: u32 = 38;

#[derive(Debug)]
pub enum NumErr {
    TooBig,
}
pub type NR<T> = Result<T, NumErr>;

pub fn p10(n: u32) -> i128 {
    10i128.pow(n)
}

pub fn ndigits(m: i128) -> u32 {
    let mut x = m.unsigned_abs();
    let mut n = 0;
    while x > 0 {
        x /= 10;
        n += 1;
    }
    n
}

/// m / 10^d, rounded half to even
pub fn div_round_even(m: i128, d: u32) -> i128 {
    if d == 0 {
        return m;
    }
    if d > 38 {
        return 0;
    }
    let p = p10(d) as u128;
    let a = m.unsigned_abs();
    let (q, r) = (a / p, a % p);
    let twice = r * 2;
    let up = twice > p || (twice == p && q % 2 == 1);
    let q = (q + up as u128) as i128;
    if m < 0 {
        -q
    } else {
        q
    }
}

pub fn from_big(b: BigInt) -> Value {
    match b.to_i64() {
        Some(i) => Value::Int(i),
        None => Value::Big(Rc::new(b)),
    }
}

pub fn from_i128(i: i128) -> Value {
    match i64::try_from(i) {
        Ok(v) => Value::Int(v),
        Err(_) => Value::Big(Rc::new(BigInt::from_i128(i))),
    }
}

/// m / 10^s in simplest form, keeping at most 38 digits (rounding the rest away)
pub fn fit(mut m: i128, mut s: i64) -> NR<Value> {
    if m == 0 {
        return Ok(Value::Int(0));
    }
    let nd = ndigits(m);
    if nd > MAX_DIGITS {
        let drop = nd - MAX_DIGITS;
        m = div_round_even(m, drop);
        s -= drop as i64;
    }
    while s > 0 && m % 10 == 0 {
        m /= 10;
        s -= 1;
    }
    if s <= 0 {
        let k = (-s) as u32;
        if k > 38 {
            return Err(NumErr::TooBig);
        }
        let m = m.checked_mul(p10(k)).ok_or(NumErr::TooBig)?;
        return Ok(from_i128(m));
    }
    if s > 400 {
        // smaller than anything useful
        return Ok(Value::Int(0));
    }
    Ok(Value::Dec(Rc::new(Dec { m, s: s as u32 })))
}

/// A literal such as 12 or 2.50
pub fn parse_literal(text: &str) -> Value {
    match text.split_once('.') {
        None => {
            if text.len() <= 18 {
                Value::Int(text.parse::<i64>().unwrap_or(0))
            } else {
                from_big(BigInt::parse(text.trim_start_matches('0')))
            }
        }
        Some((ip, fp)) => {
            let digits: String = format!("{}{}", ip, fp);
            let trimmed = digits.trim_start_matches('0');
            let mut s = fp.len() as i64;
            let mut m: i128;
            if trimmed.len() > 38 {
                let cut = trimmed.len() - 38;
                m = trimmed[..38].parse::<i128>().unwrap_or(0);
                // round the digit we cut
                if trimmed.as_bytes()[38] >= b'5' {
                    m += 1;
                }
                s -= cut as i64;
            } else {
                m = if trimmed.is_empty() { 0 } else { trimmed.parse::<i128>().unwrap_or(0) };
            }
            fit(m, s).unwrap_or(Value::Int(0))
        }
    }
}

/// Text that looks like a number ("42", "3.5", " -7 ") to a number (used by "number of" and "ask number")
pub fn parse_text(raw: &str) -> Option<Value> {
    let t = raw.trim_matches(|c: char| c.is_whitespace());
    // Python's `$` also accepts one trailing newline, which trim has already removed
    let (neg, body) = match t.strip_prefix('-') {
        Some(r) => (true, r),
        None => (false, t),
    };
    let (ip, fp) = match body.split_once('.') {
        Some((a, b)) => (a, Some(b)),
        None => (body, None),
    };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    if !digits(ip) || fp.map_or(false, |f| !digits(f)) {
        return None;
    }
    let lit = parse_literal(body);
    Some(if neg { neg_value(&lit) } else { lit })
}

// ---- conversions -----------------------------------------------------------------------------

fn as_dec(v: &Value) -> NR<(i128, u32)> {
    match v {
        Value::Int(i) => Ok((*i as i128, 0)),
        Value::Dec(d) => Ok((d.m, d.s)),
        Value::Big(b) => b.to_i128().map(|m| (m, 0)).ok_or(NumErr::TooBig),
        _ => Err(NumErr::TooBig),
    }
}

fn is_whole(v: &Value) -> bool {
    matches!(v, Value::Int(_) | Value::Big(_))
}

fn to_big(v: &Value) -> BigInt {
    match v {
        Value::Int(i) => BigInt::from_i64(*i),
        Value::Big(b) => (**b).clone(),
        _ => BigInt::zero(),
    }
}

pub fn to_f64(v: &Value) -> f64 {
    match v {
        Value::Int(i) => *i as f64,
        Value::Big(b) => b.to_f64(),
        Value::Dec(d) => d.m as f64 / 10f64.powi(d.s as i32),
        _ => 0.0,
    }
}

pub fn from_f64(x: f64) -> NR<Value> {
    if !x.is_finite() {
        return Err(NumErr::TooBig);
    }
    if x == 0.0 {
        return Ok(Value::Int(0));
    }
    let t = format!("{:e}", x); // like 1.4142135623730951e0
    let (mant, exp) = t.split_once('e').unwrap();
    let exp: i64 = exp.parse().unwrap_or(0);
    let neg = mant.starts_with('-');
    let mant = mant.trim_start_matches('-');
    let (ip, fp) = mant.split_once('.').unwrap_or((mant, ""));
    let m: i128 = format!("{}{}", ip, fp).parse().unwrap_or(0);
    let s = fp.len() as i64 - exp;
    fit(if neg { -m } else { m }, s)
}

/// Bring two decimals to the same scale (rounding the more precise one if it would not fit).
fn align(a: (i128, u32), b: (i128, u32)) -> (i128, i128, u32) {
    let mut s = a.1.max(b.1);
    loop {
        let sc = |m: i128, ms: u32| -> Option<i128> {
            if s >= ms {
                let d = s - ms;
                if d > 38 {
                    None
                } else {
                    m.checked_mul(p10(d))
                }
            } else {
                Some(div_round_even(m, ms - s))
            }
        };
        if let (Some(x), Some(y)) = (sc(a.0, a.1), sc(b.0, b.1)) {
            return (x, y, s);
        }
        s -= 1;
    }
}

// ---- arithmetic ------------------------------------------------------------------------------

pub fn neg_value(v: &Value) -> Value {
    match v {
        Value::Int(i) => match i.checked_neg() {
            Some(n) => Value::Int(n),
            None => from_big(BigInt::from_i64(*i).neg()),
        },
        Value::Big(b) => from_big(b.neg()),
        Value::Dec(d) => Value::Dec(Rc::new(Dec { m: -d.m, s: d.s })),
        _ => v.clone(),
    }
}

pub fn add(a: &Value, b: &Value) -> NR<Value> {
    if let (Value::Int(x), Value::Int(y)) = (a, b) {
        return Ok(match x.checked_add(*y) {
            Some(r) => Value::Int(r),
            None => from_i128(*x as i128 + *y as i128),
        });
    }
    if is_whole(a) && is_whole(b) {
        return Ok(from_big(to_big(a).add(&to_big(b))));
    }
    let (x, y) = (as_dec(a)?, as_dec(b)?);
    let (mut s_try, mut xa, mut ya) = (0, x, y);
    loop {
        let (p, q, s) = align(xa, ya);
        if let Some(sum) = p.checked_add(q) {
            return fit(sum, s as i64);
        }
        s_try += 1;
        if s_try > 40 || s == 0 {
            return Err(NumErr::TooBig);
        }
        // too many digits: drop one from both and try again
        xa = (div_round_even(p, 1), s - 1);
        ya = (div_round_even(q, 1), s - 1);
    }
}

pub fn sub(a: &Value, b: &Value) -> NR<Value> {
    if let (Value::Int(x), Value::Int(y)) = (a, b) {
        return Ok(match x.checked_sub(*y) {
            Some(r) => Value::Int(r),
            None => from_i128(*x as i128 - *y as i128),
        });
    }
    add(a, &neg_value(b))
}

pub fn mul(a: &Value, b: &Value) -> NR<Value> {
    if let (Value::Int(x), Value::Int(y)) = (a, b) {
        return Ok(match x.checked_mul(*y) {
            Some(r) => Value::Int(r),
            None => from_i128(*x as i128 * *y as i128), // i64 * i64 always fits in i128
        });
    }
    if is_whole(a) && is_whole(b) {
        return Ok(from_big(to_big(a).mul(&to_big(b))));
    }
    let (mut x, mut y) = (as_dec(a)?, as_dec(b)?);
    loop {
        if let Some(m) = x.0.checked_mul(y.0) {
            return fit(m, x.1 as i64 + y.1 as i64);
        }
        // too many digits: drop one from the longer one that has decimals
        let drop_x = x.1 > 0 && (y.1 == 0 || ndigits(x.0) >= ndigits(y.0));
        if drop_x {
            x = (div_round_even(x.0, 1), x.1 - 1);
        } else if y.1 > 0 {
            y = (div_round_even(y.0, 1), y.1 - 1);
        } else {
            return Err(NumErr::TooBig);
        }
    }
}

/// a / b for decimals (b is not zero): up to 38 digits, rounded half to even
fn dec_div(a: (i128, u32), b: (i128, u32)) -> NR<Value> {
    let neg = (a.0 < 0) != (b.0 < 0);
    let na = a.0.unsigned_abs();
    let mut nb = b.0.unsigned_abs();
    let mut sb = b.1 as i64;
    let limit: u128 = 10u128.pow(37);
    while nb >= limit {
        nb = (nb + 5) / 10;
        sb -= 1;
    }
    let q0 = na / nb;
    let mut r = na % nb;
    let mut m: u128 = q0;
    let mut f: i64 = 0;
    let mut sig = if m == 0 { 0 } else { ndigits(m as i128) };
    while r != 0 && sig < MAX_DIGITS {
        r *= 10;
        let d = r / nb;
        r %= nb;
        m = m * 10 + d;
        f += 1;
        if m != 0 {
            sig = ndigits(m as i128);
        }
    }
    if r != 0 {
        let twice = r * 2;
        if twice > nb || (twice == nb && m % 2 == 1) {
            m += 1;
        }
    }
    let mm = if neg { -(m as i128) } else { m as i128 };
    fit(mm, f + a.1 as i64 - sb)
}

/// "/" : whole when it divides evenly, otherwise an exact-ish decimal. b is not zero.
pub fn div(a: &Value, b: &Value) -> NR<Value> {
    if let (Value::Int(x), Value::Int(y)) = (a, b) {
        if *y != -1 && x % y == 0 {
            return Ok(Value::Int(x / y));
        }
    }
    if is_whole(a) && is_whole(b) {
        let (q, r) = to_big(a).divmod_floor(&to_big(b));
        if r.is_zero() {
            return Ok(from_big(q));
        }
    }
    dec_div(as_dec(a)?, as_dec(b)?)
}

/// floor of a / b, as a whole number. b is not zero.
pub fn floor_div(a: &Value, b: &Value) -> NR<Value> {
    if let (Value::Int(x), Value::Int(y)) = (a, b) {
        if !(*x == i64::MIN && *y == -1) {
            let mut q = x / y;
            if x % y != 0 && ((*x < 0) != (*y < 0)) {
                q -= 1;
            }
            return Ok(Value::Int(q));
        }
    }
    if is_whole(a) && is_whole(b) {
        return Ok(from_big(to_big(a).divmod_floor(&to_big(b)).0));
    }
    let (x, y) = (as_dec(a)?, as_dec(b)?);
    // (xm / 10^xs) / (ym / 10^ys) = (xm * 10^ys) / (ym * 10^xs)
    let num = x.0.checked_mul(p10_checked(y.1)?).ok_or(NumErr::TooBig);
    let den = y.0.checked_mul(p10_checked(x.1)?).ok_or(NumErr::TooBig);
    match (num, den) {
        (Ok(n), Ok(d)) => Ok(from_i128(n.div_euclid(d) - if d < 0 && n.rem_euclid(d) != 0 { 1 } else { 0 })),
        _ => {
            let f = (to_f64(a) / to_f64(b)).floor();
            from_f64(f)
        }
    }
}

fn p10_checked(n: u32) -> NR<i128> {
    if n > 38 {
        Err(NumErr::TooBig)
    } else {
        Ok(p10(n))
    }
}

/// a mod b with the sign of b (like Python). b is not zero.
pub fn modulo(a: &Value, b: &Value) -> NR<Value> {
    if let (Value::Int(x), Value::Int(y)) = (a, b) {
        if *y != -1 {
            let mut r = x % y;
            if r != 0 && ((r < 0) != (*y < 0)) {
                r += y;
            }
            return Ok(Value::Int(r));
        } else {
            return Ok(Value::Int(0));
        }
    }
    if is_whole(a) && is_whole(b) {
        return Ok(from_big(to_big(a).divmod_floor(&to_big(b)).1));
    }
    let q = floor_div(a, b)?;
    sub(a, &mul(b, &q)?)
}

pub fn pow(a: &Value, b: &Value) -> NR<Value> {
    // whole ** whole (not negative)
    if is_whole(a) && is_whole(b) && !is_neg(b) {
        let e = match b {
            Value::Int(i) => *i as u32,
            _ => return Err(NumErr::TooBig),
        };
        if let Value::Int(x) = a {
            if let Some(r) = x.checked_pow(e) {
                return Ok(Value::Int(r));
            }
        }
        return Ok(from_big(to_big(a).pow(e)));
    }
    if is_whole(b) {
        // a whole exponent (maybe negative) on any base: multiply (or divide) repeatedly
        let e = match b {
            Value::Int(i) => *i,
            _ => return Err(NumErr::TooBig),
        };
        let base = as_dec(a)?;
        let mut acc: Value = Value::Int(1);
        let mut cur: Value = fit(base.0, base.1 as i64)?;
        let mut n = e.unsigned_abs();
        while n > 0 {
            if n & 1 == 1 {
                acc = mul(&acc, &cur)?;
            }
            n >>= 1;
            if n > 0 {
                cur = mul(&cur, &cur)?;
            }
        }
        if e < 0 {
            return div(&Value::Int(1), &acc);
        }
        return Ok(acc);
    }
    // a fraction as exponent: use floating point (about 15 digits)
    from_f64(to_f64(a).powf(to_f64(b)))
}

pub fn is_neg(v: &Value) -> bool {
    match v {
        Value::Int(i) => *i < 0,
        Value::Big(b) => b.is_neg(),
        Value::Dec(d) => d.m < 0,
        _ => false,
    }
}

pub fn is_zero(v: &Value) -> bool {
    matches!(v, Value::Int(0))
}

pub fn abs(v: &Value) -> Value {
    if is_neg(v) {
        neg_value(v)
    } else {
        v.clone()
    }
}

pub fn cmp(a: &Value, b: &Value) -> Ordering {
    match (a, b) {
        (Value::Int(x), Value::Int(y)) => x.cmp(y),
        (Value::Big(_), _) | (_, Value::Big(_)) if is_whole(a) && is_whole(b) => to_big(a).cmp(&to_big(b)),
        _ => {
            let (x, y) = match (as_dec(a), as_dec(b)) {
                (Ok(x), Ok(y)) => (x, y),
                _ => return to_f64(a).partial_cmp(&to_f64(b)).unwrap_or(Ordering::Equal),
            };
            // compare signs first so that a big scale difference cannot overflow
            let (sx, sy) = (x.0.signum(), y.0.signum());
            if sx != sy {
                return sx.cmp(&sy);
            }
            let d = x.1.max(y.1);
            let fx = if d >= x.1 { x.0.checked_mul(p10_or_max(d - x.1)) } else { None };
            let fy = if d >= y.1 { y.0.checked_mul(p10_or_max(d - y.1)) } else { None };
            match (fx, fy) {
                (Some(p), Some(q)) => p.cmp(&q),
                _ => to_f64(a).partial_cmp(&to_f64(b)).unwrap_or(Ordering::Equal),
            }
        }
    }
}

fn p10_or_max(n: u32) -> i128 {
    if n > 38 {
        i128::MAX
    } else {
        p10(n)
    }
}

/// integer square root of a u128 (floor)
fn isqrt(n: u128) -> u128 {
    if n < 2 {
        return n;
    }
    let mut x = (n as f64).sqrt() as u128;
    while x * x > n {
        x -= 1;
    }
    while (x + 1) * (x + 1) <= n {
        x += 1;
    }
    x
}

/// square root of a number that is not negative
pub fn sqrt(v: &Value) -> NR<Value> {
    match v {
        Value::Int(i) => {
            let r = isqrt(*i as u128);
            if r * r == *i as u128 {
                return Ok(Value::Int(r as i64));
            }
        }
        Value::Big(b) => {
            if let Some(i) = b.to_i128() {
                let r = isqrt(i as u128);
                if r * r == i as u128 {
                    return Ok(from_i128(r as i128));
                }
            } else {
                return from_f64(b.to_f64().sqrt());
            }
        }
        _ => {}
    }
    let (m, s) = as_dec(v)?;
    // result = isqrt(m * 10^(2k - s)) / 10^k, with as many digits as fit
    let nd = ndigits(m) as i64;
    let mut k: i64 = ((38 - nd + s as i64) / 2).min(19);
    if 2 * k < s as i64 {
        k = (s as i64 + 1) / 2;
    }
    let shift = 2 * k - s as i64;
    let scaled: u128 = if shift >= 0 {
        match (m as u128).checked_mul(10u128.pow(shift as u32)) {
            Some(x) => x,
            None => return from_f64(to_f64(v).sqrt()),
        }
    } else {
        (m as u128) / 10u128.pow((-shift) as u32)
    };
    let r = isqrt(scaled);
    fit(r as i128, k)
}

/// floor of a number, as a whole number
pub fn floor(v: &Value) -> NR<Value> {
    match v {
        Value::Dec(d) => Ok(from_i128(d.m.div_euclid(p10_checked(d.s).unwrap_or(i128::MAX)))),
        _ => Ok(v.clone()),
    }
}

pub fn ceiling(v: &Value) -> NR<Value> {
    match v {
        Value::Dec(d) => {
            let p = p10_checked(d.s).unwrap_or(i128::MAX);
            Ok(from_i128(-((-d.m).div_euclid(p))))
        }
        _ => Ok(v.clone()),
    }
}

/// round half up (2.5 becomes 3, -2.5 becomes -2) to `places` decimal places, exactly
pub fn round_places(v: &Value, places: u32) -> NR<Value> {
    match v {
        Value::Dec(d) if d.s > places => {
            let drop = d.s - places;
            let p = p10_checked(drop)?;
            let q = (d.m + p / 2).div_euclid(p);
            fit(q, places as i64)
        }
        _ => Ok(v.clone()),
    }
}

/// text of a number with exactly `places` decimals (after rounding half up)
pub fn fixed(v: &Value, places: u32) -> NR<String> {
    let r = round_places(v, places)?;
    let (neg, mut digits, mut scale) = match &r {
        Value::Int(i) => (*i < 0, i.unsigned_abs().to_string(), 0u32),
        Value::Big(b) => (b.is_neg(), b.abs().to_string(), 0),
        Value::Dec(d) => (d.m < 0, d.m.unsigned_abs().to_string(), d.s),
        _ => (false, "0".to_string(), 0),
    };
    while scale < places {
        digits.push('0');
        scale += 1;
    }
    let mut out = String::new();
    if neg {
        out.push('-');
    }
    if scale == 0 {
        out.push_str(&digits);
    } else {
        let sc = scale as usize;
        if digits.len() <= sc {
            out.push_str("0.");
            for _ in 0..(sc - digits.len()) {
                out.push('0');
            }
            out.push_str(&digits);
        } else {
            out.push_str(&digits[..digits.len() - sc]);
            out.push('.');
            out.push_str(&digits[digits.len() - sc..]);
        }
    }
    Ok(out)
}

/// How a non-whole number is shown: exactly, up to 10 significant digits.
pub fn show_dec(d: &Dec) -> String {
    let neg = d.m < 0;
    let mut coeff = d.m.unsigned_abs().to_string();
    let mut exp: i64 = -(d.s as i64);
    if coeff.len() > 10 {
        let tail = coeff[10..].to_string();
        let head = coeff[..10].to_string();
        let first = tail.as_bytes()[0];
        let rest_zero = tail[1..].bytes().all(|b| b == b'0');
        let up = first > b'5' || (first == b'5' && (!rest_zero || (head.as_bytes()[9] - b'0') % 2 == 1));
        exp += tail.len() as i64;
        coeff = head;
        if up {
            let v: u64 = coeff.parse::<u64>().unwrap() + 1;
            coeff = v.to_string();
        }
    }
    let mut out = String::new();
    if exp >= 0 {
        out.push_str(&coeff);
        for _ in 0..exp {
            out.push('0');
        }
    } else {
        let pos = coeff.len() as i64 + exp;
        if pos <= 0 {
            out.push_str("0.");
            for _ in 0..(-pos) {
                out.push('0');
            }
            out.push_str(&coeff);
        } else {
            out.push_str(&coeff[..pos as usize]);
            out.push('.');
            out.push_str(&coeff[pos as usize..]);
        }
    }
    if out.contains('.') {
        while out.ends_with('0') {
            out.pop();
        }
        if out.ends_with('.') {
            out.pop();
        }
    }
    if out.is_empty() || out == "0" {
        return "0".to_string();
    }
    if neg {
        format!("-{}", out)
    } else {
        out
    }
}

/// sum of numbers, in order
pub fn sum(items: &[Value]) -> NR<Value> {
    let mut acc = Value::Int(0);
    for x in items {
        acc = add(&acc, x)?;
    }
    Ok(acc)
}

/// the whole number of a value that is known to be whole-valued (item numbers, counts); None if it does not fit
pub fn as_whole_i64(v: &Value) -> Option<i64> {
    match v {
        Value::Int(i) => Some(*i),
        _ => None,
    }
}
