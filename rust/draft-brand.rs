
/// BangunWebAi: merek di layar sesi baru, menggantikan logo kata "opencode" (Easter egg tetap ada di
/// fitur `egg`, hanya tidak dipasang di sini). Logo digambar dari kotak-kotak seperti `egg::logo_at`,
/// sama dengan branding/logo.svg: persegi indigo 48 unit + tiga blok putih + satu blok miring.
fn bw_brand(p: &Pal) -> El {
    const INDIGO: rune::Color = rune::Color::from_rgb8(0x4f, 0x46, 0xe5);
    const WHITE: rune::Color = rune::Color::from_rgb8(0xff, 0xff, 0xff);
    const SOFT: rune::Color = rune::Color::from_rgb8(0xc7, 0xd2, 0xfe);
    let k = 60.0 / 48.0;
    let block = |x: f32, y: f32, c: rune::Color| el().absolute(x * k, y * k).size(11.0 * k, 11.0 * k).radius(2.5 * k).fill(c);
    let logo = el()
        .key("bw-logo")
        .size(48.0 * k, 48.0 * k)
        .radius(13.0 * k)
        .fill(INDIGO)
        .dir(rune::Direction::Ltr)
        .a11y_hidden()
        .child(block(12.0, 24.0, WHITE))
        .child(block(25.0, 24.0, WHITE))
        .child(block(12.0, 11.0, WHITE))
        .child(block(26.5, 9.5, SOFT));
    col()
        .key("wordmark-row")
        .w_full()
        .center()
        .gap(10.0)
        .child(logo)
        .child(text("BangunWebAi").font(TextStyle::new(32.0, 760.0).lh(38.0).tracking(-0.9)).color(p.text))
        .child(text("Tulis idemu, AI BangunWeb yang mengerjakannya.").font(TextStyle::new(15.0, 440.0).lh(20.0)).color(p.muted))
}
