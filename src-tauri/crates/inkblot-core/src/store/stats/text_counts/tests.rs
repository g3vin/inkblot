//! The narrow parse against the full one it replaces, which stays here as the oracle.

use serde_json::{json, Value};

use super::*;
use crate::doc_kind::{CANVAS_SUFFIX, MAP_SUFFIX, TIMELINE_SUFFIX};

/// Counting the way `project_word_counts` did: a full `Value`, then `count_document`.
fn oracle(doc_path: &str, json: &str) -> Result<DocWordCount, String> {
    serde_json::from_str::<Value>(json)
        .map(|raw| count_document(doc_path, &raw))
        .map_err(|error| format!("{:?}: {error}", error.classify()))
}

fn assert_same(doc_path: &str, json: &str) -> Result<DocWordCount, String> {
    let counted = count_document_json(doc_path, json)
        .map_err(|error| format!("{:?}: {error}", error.classify()));
    assert_eq!(counted, oracle(doc_path, json), "{doc_path}: {json:.80}");
    counted
}

fn narrow_parse_accepts(json: &str) -> bool {
    serde_json::from_str::<TextCountOnly>(json).is_ok()
}

fn text(value: &str) -> Value {
    json!({ "type": "text", "text": value })
}

fn paragraph(children: Vec<Value>) -> Value {
    json!({ "type": "paragraph", "content": children })
}

/// A body of about `words` words in paragraphs, with a list, a table, CJK and a hard break.
fn body(words: usize, seed: usize) -> Value {
    let vocabulary = [
        "She",
        "hesitated",
        "at",
        "the",
        "door,",
        "then",
        "went",
        "in.",
    ];
    let sentence = |n: usize| -> String {
        (0..n)
            .map(|i| vocabulary[(i + seed) % vocabulary.len()])
            .collect::<Vec<_>>()
            .join(" ")
    };
    let mut blocks = vec![
        json!({ "type": "heading", "attrs": { "level": 1 }, "content": [text("Chapter one")] }),
        json!({ "type": "bulletList", "content": [
            { "type": "listItem", "content": [paragraph(vec![text("first item")])] },
            { "type": "listItem", "content": [paragraph(vec![text("second"), text(" item")])] },
        ] }),
        json!({ "type": "table", "content": [{ "type": "tableRow", "content": [
            { "type": "tableCell", "content": [paragraph(vec![text("cell one")])] },
            { "type": "tableCell", "content": [paragraph(vec![text("雨が降っている")])] },
        ] }] }),
        paragraph(vec![
            text("你好，世界"),
            json!({ "type": "hardBreak" }),
            text("über café"),
        ]),
        json!({ "type": "image", "attrs": { "src": "a.png" } }),
    ];
    let mut left = words;
    while left > 0 {
        let n = left.min(80);
        blocks.push(paragraph(vec![text(&sentence(n))]));
        left -= n;
    }
    json!({ "type": "doc", "content": blocks })
}

/// A text document as the store writes it: content, notes and `versions` stamped from
/// earlier drafts.
fn text_document(words: usize, versions: usize) -> String {
    let history: Vec<Value> = (0..versions)
        .map(|i| {
            json!({
                "id": format!("v{i}"), "timestamp": "2026-03-14T09:30:00.000Z", "kind": "text",
                "name": null, "auto": true, "sessionId": "s1", "words": words,
                "contentHtml": format!("<p>{}</p>", "draft words ".repeat(words / 2)),
                "contentJson": body(words, i),
            })
        })
        .collect();
    json!({ "content": body(words, 7), "notes": [{ "id": "n1", "text": "a note" }], "versions": history })
        .to_string()
}

#[test]
fn text_documents_count_as_the_full_parse_counts_them() {
    for versions in [0, 20, 200] {
        let json = text_document(300, versions);
        assert!(
            narrow_parse_accepts(&json),
            "{versions} versions took the full parse"
        );
        let counted = assert_same("chapters/one", &json).unwrap();
        assert!(counted.words > 300 && counted.chars > 0);
    }
}

#[test]
fn other_kinds_are_counted_from_the_full_parse() {
    let canvas = json!({ "nodes": [{ "text": "a card here" }, { "label": "group" }], "edges": [{ "label": "leads to" }] });
    assert_eq!(
        assert_same(&format!("board{CANVAS_SUFFIX}"), &canvas.to_string())
            .unwrap()
            .words,
        6
    );
    let map =
        json!({ "pins": [{ "label": "Harbor town", "note": "where it starts" }], "versions": [] });
    assert_same(&format!("world{MAP_SUFFIX}"), &map.to_string()).unwrap();
    let timeline = json!({ "content": body(50, 0), "lanes": [] });
    assert_eq!(
        assert_same(&format!("plot{TIMELINE_SUFFIX}"), &timeline.to_string())
            .unwrap()
            .words,
        0
    );
}

#[test]
fn malformed_files_get_the_full_parse_outcome() {
    let deep = format!("{}1{}", "[".repeat(200), "]".repeat(200));
    let cases = [
        "[]".to_string(),
        r#"[{"type":"text","text":"hi"}]"#.to_string(),
        r#"[{"content":{"type":"doc","content":[{"type":"text","text":"hi"}]}}]"#.to_string(),
        r#""a string""#.to_string(),
        "42".to_string(),
        String::new(),
        "   ".to_string(),
        "{".to_string(),
        r#"{"content": }"#.to_string(),
        r#"{"content":{"type":"doc"}} trailing"#.to_string(),
        r#"{"content":{"type":"text","text":"one"},"content":{"type":"text","text":"two words"}}"#
            .to_string(),
        r#"{"content":null}"#.to_string(),
        r#"{"content":"just a string"}"#.to_string(),
        r#"{"notes":[]}"#.to_string(),
        "{}".to_string(),
        "\u{feff}{}".to_string(),
        // Checked only by a full parse of the other keys, never by skipping them.
        r#"{"content":{"type":"text","text":"x"},"versions":[1e400]}"#.to_string(),
        format!(r#"{{"content":{{"type":"text","text":"x"}},"versions":{deep}}}"#),
        r#"{"content":{"type":"text","text":"x"},"versions":["\ud800"]}"#.to_string(),
        r#"{"content":{"type":"text","text":"x"},"versions":["\x"]}"#.to_string(),
        // An escaped key is still `content` to a full parse.
        r#"{"cont\u0065nt":{"type":"text","text":"escaped key"}}"#.to_string(),
        " \n\t{\"content\":{\"type\":\"text\",\"text\":\"leading space\"}}".to_string(),
    ];
    for json in &cases {
        assert_same("chapters/one", json).ok();
    }
    assert!(!narrow_parse_accepts(&cases[16]) && !narrow_parse_accepts(&cases[17]));
    assert!(narrow_parse_accepts(&cases[20]));
    assert_eq!(assert_same("chapters/one", &cases[10]).unwrap().words, 2);
}

/// `cargo test -p inkblot-core --release -- --ignored word_counts_speed`
#[test]
#[ignore]
fn word_counts_speed() {
    use std::time::Instant;
    let json = text_document(10_000, 200);
    let median = |mut runs: Vec<f64>| {
        runs.sort_by(f64::total_cmp);
        runs[runs.len() / 2]
    };
    let (mut old, mut new) = (Vec::new(), Vec::new());
    for _ in 0..50 {
        let start = Instant::now();
        let a = oracle("chapters/one", &json).unwrap();
        old.push(start.elapsed().as_secs_f64());
        let start = Instant::now();
        let b = count_document_json("chapters/one", &json).unwrap();
        new.push(start.elapsed().as_secs_f64());
        assert_eq!(a, b);
    }
    let (old, new) = (median(old), median(new));
    println!(
        "{} MB: full {:.1} ms, narrow {:.1} ms ({:.0}%)",
        json.len() / 1_000_000,
        old * 1e3,
        new * 1e3,
        new / old * 100.0
    );
    assert!(
        new <= old * 0.4,
        "narrow parse {:.0}% of the full one",
        new / old * 100.0
    );
}
