//! Counting a document straight from its file's text, without building the parts the
//! count never reads.
//!
//! A text document's file carries its whole version history, often most of its bytes,
//! and the count reads only `content`. So for text documents the file is parsed into
//! `content` alone, with every other key checked and dropped. The check is the same one
//! a full `Value` parse makes (numbers in range, strings well formed, the nesting limit),
//! so a file is refused exactly when the full parse would refuse it. Anything the
//! narrow parse refuses, including a duplicate `content` key, goes through the full
//! parse, so its outcome and error are the ones a full parse gives.

use std::fmt;

use serde::de::{self, Deserialize, Deserializer, MapAccess, SeqAccess, Visitor};
use serde_json::Value;

use super::count_document;
use crate::types::DocWordCount;

/// [`count_document`] from a document file's text.
pub fn count_document_json(doc_path: &str, json: &str) -> serde_json::Result<DocWordCount> {
    // A derived struct would also take a top-level array by position; only an object
    // tries the narrow parse.
    let object = json
        .trim_start_matches([' ', '\t', '\n', '\r'])
        .starts_with('{');
    if crate::doc_kind::is_text_doc(doc_path) && object {
        if let Ok(only) = serde_json::from_str::<TextCountOnly>(json) {
            return Ok(count_document(
                doc_path,
                &serde_json::json!({ "content": only.content }),
            ));
        }
    }
    Ok(count_document(doc_path, &serde_json::from_str(json)?))
}

/// A text document's `content`, `Null` when the key is absent, as `raw["content"]` reads it.
struct TextCountOnly {
    content: Value,
}

impl<'de> Deserialize<'de> for TextCountOnly {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_map(TextCountOnlyVisitor)
    }
}

struct TextCountOnlyVisitor;

impl<'de> Visitor<'de> for TextCountOnlyVisitor {
    type Value = TextCountOnly;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("a document object")
    }

    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<TextCountOnly, A::Error> {
        let mut content = None;
        while let Some(key) = map.next_key::<Key>()? {
            match key {
                Key::Content if content.is_some() => {
                    // A full parse keeps the last; leave the choice to it.
                    return Err(de::Error::duplicate_field("content"));
                }
                Key::Content => content = Some(map.next_value::<Value>()?),
                Key::Other => {
                    map.next_value::<Checked>()?;
                }
            }
        }
        Ok(TextCountOnly {
            content: content.unwrap_or(Value::Null),
        })
    }
}

enum Key {
    Content,
    Other,
}

impl<'de> Deserialize<'de> for Key {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct KeyVisitor;
        impl Visitor<'_> for KeyVisitor {
            type Value = Key;
            fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
                f.write_str("a key")
            }
            fn visit_str<E: de::Error>(self, key: &str) -> Result<Key, E> {
                Ok(if key == "content" {
                    Key::Content
                } else {
                    Key::Other
                })
            }
        }
        deserializer.deserialize_identifier(KeyVisitor)
    }
}

/// Any JSON value, parsed as a `Value` would be and then dropped. `IgnoredAny` would be
/// cheaper but checks less: it takes `1e400` and nesting past the recursion limit,
/// which a full parse refuses.
struct Checked;

impl<'de> Deserialize<'de> for Checked {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        deserializer.deserialize_any(CheckedVisitor)
    }
}

struct CheckedVisitor;

impl<'de> Visitor<'de> for CheckedVisitor {
    type Value = Checked;

    fn expecting(&self, f: &mut fmt::Formatter) -> fmt::Result {
        f.write_str("any JSON value")
    }
    fn visit_bool<E>(self, _: bool) -> Result<Checked, E> {
        Ok(Checked)
    }
    fn visit_i64<E>(self, _: i64) -> Result<Checked, E> {
        Ok(Checked)
    }
    fn visit_u64<E>(self, _: u64) -> Result<Checked, E> {
        Ok(Checked)
    }
    fn visit_f64<E>(self, _: f64) -> Result<Checked, E> {
        Ok(Checked)
    }
    fn visit_str<E>(self, _: &str) -> Result<Checked, E> {
        Ok(Checked)
    }
    fn visit_unit<E>(self) -> Result<Checked, E> {
        Ok(Checked)
    }
    fn visit_seq<A: SeqAccess<'de>>(self, mut seq: A) -> Result<Checked, A::Error> {
        while seq.next_element::<Checked>()?.is_some() {}
        Ok(Checked)
    }
    fn visit_map<A: MapAccess<'de>>(self, mut map: A) -> Result<Checked, A::Error> {
        while map.next_entry::<Checked, Checked>()?.is_some() {}
        Ok(Checked)
    }
}

#[cfg(test)]
mod tests;
