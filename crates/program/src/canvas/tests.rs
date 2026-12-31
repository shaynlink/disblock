use super::*;

/// The one image of the Cloud these programs name.
const CHOSEN: &str = "0b9a3c52-7d4e-4f7a-9c1d-2e5f60718293";

fn canvas(element: serde_json::Value) -> Canvas {
    serde_json::from_value(serde_json::json!({
        "id": "rank",
        "name": "Rank",
        "width": 800,
        "height": 200,
        "args": [
            { "name": "xp", "kind": "number" },
            { "name": "goal", "kind": "number" },
            { "name": "name", "kind": "text" },
            { "name": "accent", "kind": "color" }
        ],
        "elements": [element]
    }))
    .expect("valid canvas")
}

fn bar() -> serde_json::Value {
    serde_json::json!({
        "x": 40, "y": 120, "width": "720 * progress(xp, goal)", "height": 30,
        "fill": { "type": "solid", "color": "{accent}" },
        "shape": { "type": "rectangle", "radius": 15 }
    })
}

fn call(canvas: Canvas, args: &[(&str, &str)]) -> Canvas {
    CanvasCall {
        canvas: Arc::new(canvas),
        args: args
            .iter()
            .map(|&(name, value)| (name.to_owned(), value.to_owned()))
            .collect(),
        media: Arc::new(BTreeSet::from([CHOSEN.to_owned()])),
    }
    .resolve()
}

fn element_error(element: serde_json::Value) -> ElementError {
    match canvas(element).check().expect_err("an invalid element") {
        CanvasError::Element(1, error) => error,
        other => panic!("unexpected error: {other:?}"),
    }
}

#[test]
fn measures_follow_the_arguments() {
    canvas(bar()).check().expect("a valid canvas");
    let drawn = call(
        canvas(bar()),
        &[("xp", "50"), ("goal", "200"), ("accent", "#57F287")],
    );
    assert_eq!(drawn.elements[0].width, Measure::Fixed(180));
    assert_eq!(
        drawn.elements[0].fill,
        Some(Paint::Solid {
            color: "#57F287".to_owned()
        })
    );

    let without = call(canvas(bar()), &[("accent", "url(#a)\"/>")]);
    assert_eq!(without.elements[0].width, Measure::Fixed(0));
    assert_eq!(
        without.elements[0].fill,
        Some(Paint::Solid {
            color: FALLBACK_COLOR.to_owned()
        })
    );
}

#[test]
fn texts_hold_formulas() {
    let element = serde_json::json!({
        "x": 0, "y": 0, "width": 400, "height": 40,
        "shape": { "type": "text", "size": 30, "text": "{upper(name)}: {xp}/{goal} ({round(100 * xp / goal)}%) {" }
    });
    let drawn = call(
        canvas(element),
        &[("xp", "50"), ("goal", "abc"), ("name", "Ada {xp}")],
    );
    let Shape::Text { text, .. } = &drawn.elements[0].shape else {
        panic!("a text");
    };
    assert_eq!(text, "ADA {XP}: 50/0 (0%) {");
}

#[test]
fn hides_elements_whose_condition_is_false() {
    let mut element = bar();
    element["visible_if"] = "xp >= goal".into();
    let with = |xp| call(canvas(element.clone()), &[("xp", xp), ("goal", "10")]);
    assert_eq!(with("9").elements.len(), 0);
    assert_eq!(with("10").elements.len(), 1);
}

#[test]
fn refuses_what_could_not_be_drawn() {
    let with = |change: &dyn Fn(&mut serde_json::Value)| {
        let mut element = bar();
        change(&mut element);
        element_error(element)
    };
    assert_eq!(
        with(&|it| it["width"] = "xp *".into()),
        ElementError::Formula("xp *".to_owned(), FormulaError::UnexpectedEnd)
    );
    assert_eq!(
        with(&|it| it["visible_if"] = "level > 3".into()),
        ElementError::Formula(
            "level > 3".to_owned(),
            FormulaError::UnknownName("level".to_owned())
        )
    );
    assert_eq!(
        with(&|it| it["fill"]["color"] = "red".into()),
        ElementError::InvalidColor("red".to_owned())
    );
    for url in ["http://example.com/a.png", "file:///etc/passwd", "0"] {
        assert_eq!(
            with(&|it| it["shape"] = serde_json::json!({ "type": "image", "url": url })),
            ElementError::InvalidImage(url.to_owned())
        );
    }
    for points in [
        serde_json::json!([[0, 0]]),
        serde_json::json!([[0, 0], [1_001, 0]]),
    ] {
        assert_eq!(
            with(&|it| it["shape"] = serde_json::json!({ "type": "path", "points": points })),
            ElementError::InvalidPath
        );
    }

    let refuse = |change: &dyn Fn(&mut Canvas)| {
        let mut canvas = canvas(bar());
        change(&mut canvas);
        canvas.check().expect_err("an invalid canvas")
    };
    assert_eq!(refuse(&|it| it.width = 2_049), CanvasError::InvalidSize);
    assert_eq!(
        refuse(&|it| it.name = " ".to_owned()),
        CanvasError::InvalidName
    );
    for name in ["", "1xp", "my xp", "and"] {
        assert_eq!(
            refuse(&|it| name.clone_into(&mut it.args[0].name)),
            CanvasError::InvalidArgName(name.to_owned())
        );
    }
    assert_eq!(
        refuse(&|it| it.args[1].name = "xp".to_owned()),
        CanvasError::DuplicateArg("xp".to_owned())
    );
    assert_eq!(
        refuse(&|it| it.elements = vec![it.elements[0].clone(); 101]),
        CanvasError::TooManyElements
    );
}

fn picture(url: &str) -> serde_json::Value {
    serde_json::json!({
        "x": 0, "y": 0, "width": 100, "height": 100,
        "shape": { "type": "image", "url": url }
    })
}

#[test]
fn shows_only_the_images_of_the_cloud_the_program_names() {
    let chosen = format!("media:{CHOSEN}");
    let guessed = format!("media:{}", CHOSEN.replace('0', "1"));
    canvas(picture(&chosen)).check().expect("a valid canvas");
    assert!(matches!(
        element_error(picture("media:anything")),
        ElementError::InvalidImage(_)
    ));

    let shown = |value: &str| {
        let drawn = call(canvas(picture("{name}")), &[("name", value)]);
        drawn.image_urls().collect::<String>()
    };
    assert_eq!(shown(&chosen), chosen);
    assert_eq!(shown(&guessed), "");
    assert_eq!(
        shown("https://example.com/a.png"),
        "https://example.com/a.png"
    );
}

/// The image editor shows the same costs: `web/src/canvas/canvas.test.ts` reads this fixture too.
#[test]
fn costs_more_units_only_when_large() {
    #[derive(Deserialize)]
    struct Case {
        width: u32,
        height: u32,
        units: i32,
    }
    let cases: Vec<Case> =
        serde_json::from_str(include_str!("../../fixtures/canvas_units.json")).expect("cases");
    for Case {
        width,
        height,
        units,
    } in cases
    {
        let canvas = Canvas {
            width,
            height,
            ..canvas(bar())
        };
        assert_eq!(canvas.extra_units(), units, "{width} × {height}");
    }
}
