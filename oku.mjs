// Bankaların sitelerinde yayımlanan organizasyon şemalarını okur (Ziraat, Halkbank, İş Bankası, Garanti BBVA, Yapı Kredi),
// son kayıtla karşılaştırır ve bankalar.json dosyasını günceller. Ek kütüphane gerekmez (Node 20+).
//   node oku.mjs                 siteleri okur
//   node oku.mjs --klasor ornek  siteler yerine ornek/ziraat.html, halkbank.html, isbank.html okunur (deneme)
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const SITELER = {
  ziraat:   { ad: "Ziraat Bankası", url: "https://www.ziraatbank.com.tr/tr/bankamiz/hakkimizda/organizasyon-yapimiz/genel-mudurluk", oku: ziraat },
  halkbank: { ad: "Halkbank", url: "https://www.halkbank.com.tr/tr/bankamiz/bizi-taniyin/organizasyon-yapisi", oku: halkbank },
  isbank:   { ad: "İş Bankası", url: "https://www.isbank.com.tr/bankamizi-taniyin/organizasyon-yapisi", oku: isbank },
  // Bu iki banka yalnızca genel müdür yardımcılığı düzeyini yayımlıyor (alan + kişi)
  garanti:  { ad: "Garanti BBVA", url: "https://www.garantibbva.com.tr/organizasyon-yapisi/genel-mudurluk-organizasyonumuz", oku: garanti, enaz: 5 },
  yapikredi:{ ad: "Yapı Kredi", url: "https://www.yapikrediinvestorrelations.com/tr/yapi-kredi-hakkinda/akordiyon-liste/ust-yonetim/268/0/0", oku: yapikredi, enaz: 7 }
};

// ---------- metin yardımcıları ----------
const VARLIK = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "-", mdash: "-", bull: "•", rsquo: "'", lsquo: "'",
  ccedil: "ç", Ccedil: "Ç", ouml: "ö", Ouml: "Ö", uuml: "ü", Uuml: "Ü", acirc: "â", Acirc: "Â", icirc: "î", ucirc: "û" };
const coz = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, k) =>
  k[0] === "#" ? String.fromCodePoint(/^#x/i.test(k) ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10)) : (VARLIK[k] ?? m));
const temiz = s => coz(s.replace(/<[^>]*>/g, " ")).replace(/[\u200b-\u200f\u2060\ufeff]/g, "").replace(/[|;\s\u00a0]+/g, " ").trim();
const govde = h => h.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, " ");
function aralik(h, bas, son) {
  const i = h.search(bas);
  if (i < 0) throw new Error("Şema bölümü sayfada bulunamadı");
  const j = h.slice(i).search(son);
  return j < 0 ? h.slice(i) : h.slice(i, i + j);
}
const parcala = (h, etiketler) => [...h.matchAll(new RegExp(`<(${etiketler})\\b[^>]*>([\\s\\S]*?)</\\1>`, "gi"))]
  .map(m => ({ e: m[1].toLowerCase(), t: temiz(m[2]) })).filter(p => p.t);

// ---------- bankaların sayfa yapıları ----------
function ziraat(html) {
  const kol = [];
  for (const p of parcala(aralik(govde(html), /id="ContentSection"/i, /<footer\b/i), "h2|h3|li")) {
    if (p.e !== "li") {
      const m = /^(.*?)\s+(Genel Müdür Yardımcılığı|Grup Başkanlığı)$/i.exec(p.t);
      if (m) kol.push({ tip: /^genel/i.test(m[2]) ? "GMY" : "GB", ust: m[1], birim: [] });
      else if (/^Genel Müdür$/i.test(p.t)) kol.push({ tip: "GM", ust: "Genel Müdür", birim: [] });
      else if (/^Yönetim Kurulu$/i.test(p.t)) kol.push({ tip: "YK", ust: "Yönetim Kurulu", birim: [] });
      else kol.push({ tip: "GB", ust: p.t, birim: [] });
    } else if (kol.length && p.t !== "Yönetim Kurulu Üyeleri") kol.at(-1).birim.push(p.t);
  }
  return kol;
}
function halkbank(html) {
  const kol = [];
  const bolum = aralik(govde(html), /<h2[^>]*>\s*(<p>)?\s*YÖNETİM KURULU\s*</, /<footer\b/i);
  for (const p of parcala(bolum, "h2|h3|li")) {
    if (p.e === "li") { if (kol.length) kol.at(-1).birim.push(p.t); continue; }
    const m = /^(Genel Müdür Yardımcı(?:sı|lığı)|Grup Başkan(?:ı|lığı))\s*[-–]\s*(.+)$/i.exec(p.t);
    if (m) kol.push({ tip: /^genel/i.test(m[1]) ? "GMY" : "GB", ust: m[2], birim: [] });
    else if (/^GENEL MÜDÜR$/i.test(p.t)) kol.push({ tip: "GM", ust: "Genel Müdür", birim: [] });
    else if (p.t === "YÖNETİM KURULU") kol.push({ tip: "YK", ust: "Yönetim Kurulu", birim: [] });
    else if (kol.length) kol.at(-1).birim.push(p.t);          // başlık olarak yazılmış birim (ör. Teftiş Kurulu Başkanlığı)
  }
  return kol;
}
function isbank(html) {
  const bolum = aralik(govde(html), /GENEL MÜDÜR YARDIMCILARI VE SORUMLULUK ALANLARI/, /i-ftr|<footer\b/i);
  const satir = bolum.replace(/<br\s*\/?>/gi, " ").split(/<\/?(?:div|p|li|ul|h\d)\b[^>]*>/i).map(temiz).filter(Boolean);
  const kol = [];
  satir.forEach((t, i) => {
    if (/^(I\.\s*)?Genel Müdür Yardımcısı$/i.test(t) && i) kol.push({ tip: "KISI", ust: satir[i - 1], birim: [] });
    else if (/^•/.test(t) && kol.length) kol.at(-1).birim.push(...t.split("•").map(x => x.trim()).filter(Boolean));
  });
  return kol;
}

// Yalnızca üst yönetimi yayımlayan bankalar: ALAN = genel müdür yardımcılığı, ALANB = yönetim başkanlığı; birim yerine kişi adı
const kisiAdi = t => t.split(" ").map(k => k.length > 2 && k === k.toLocaleUpperCase("tr-TR") ? k[0] + k.slice(1).toLocaleLowerCase("tr-TR") : k).join(" ");
function garanti(html) {
  const kol = [];
  for (const m of aralik(govde(html), /Sorumluluk\s*(<[^>]*>\s*)*<\/tr>/i, /<\/table>/i).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const h = [...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)].map(x => temiz(x[1]));
    if (/^Genel Müdür Yardımcısı$/i.test(h[1] || "") && h[0] && h[2]) kol.push({ tip: "ALAN", ust: h[2], birim: [kisiAdi(h[0])] });
  }
  return kol;
}
function yapikredi(html) {
  const kol = [];
  for (const m of govde(html).matchAll(/class="accordionItem"[^>]*>\s*<a\b[^>]*>([^<]+)<span\b[^>]*>([\s\S]*?)<\/span>/gi)) {
    const ad = kisiAdi(temiz(m[1])), g = temiz(m[2]).replace(/\s*\((CFO|CSO|COO|CIO|CTO|CRO)\)\s*$/i, "");
    let k = /^Genel Müdür Yardımcısı\s*[-–]\s*(.+)$/i.exec(g);
    if (k) kol.push({ tip: "ALAN", ust: k[1].replace(/\s+Genel Müdür Yardımcısı$/i, ""), birim: [ad] });
    else if ((k = /^(.+?)\s+Yönetim Başkanı$/i.exec(g))) kol.push({ tip: "ALANB", ust: k[1], birim: [ad] });
  }
  return kol;
}

// ---------- kayıt ve karşılaştırma ----------
export const yaz = kol => kol.filter(k => k.birim.length || !/^(GM|YK)$/.test(k.tip)).map(k => `${k.tip}|${k.ust}|${k.birim.join(";")}`).join("\n");
const say = v => v.split("\n").reduce((t, s) => t + s.split("|")[2].split(";").filter(Boolean).length, 0);
// Sıra, büyük-küçük harf ve boşluk farkı değişiklik sayılmaz
const iz = v => v.split("\n").flatMap(s => { const [t, u, b] = s.split("|"); return [`${t}|${u}|`, ...b.split(";").filter(Boolean).map(x => `${t}|${u}|${x}`)]; })
  .map(x => x.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ")).sort().join("\n");

export function isle(kayit, html, oku, bugun, enaz) {
  const kol = oku(html), veri = yaz(kol), n = say(veri), son = kayit.surum.at(-1);
  const kolon = kol.filter(k => !/^(GM|YK)$/.test(k.tip)).length;
  if (kolon < (enaz || 5) || n < (enaz || 20)) throw new Error(`Sayfa eksik okundu (${kolon} üst birim, ${n} birim)`);
  kayit.sonKontrol = bugun; delete kayit.hata;
  if (son && iz(son.veri) === iz(veri)) { delete kayit.bekleyen; return "değişiklik yok"; }
  // Birim sayısı bir anda çok düştüyse hemen inanma: ertesi gün de aynıysa kabul et
  if (son && n < say(son.veri) * .7) {
    if (!kayit.bekleyen || kayit.bekleyen.tarih === bugun || iz(kayit.bekleyen.veri) !== iz(veri)) {
      kayit.bekleyen = { tarih: kayit.bekleyen && iz(kayit.bekleyen.veri) === iz(veri) ? kayit.bekleyen.tarih : bugun, veri };
      return `şüpheli düşüş (${say(son.veri)} → ${n}), yarın yeniden bakılacak`;
    }
  }
  delete kayit.bekleyen;
  if (son && son.tarih === bugun && kayit.surum.length > 1) Object.assign(son, { veri });   // aynı gün ikinci çalıştırma
  else kayit.surum.push({ tarih: bugun, veri });
  return son ? "DEĞİŞTİ" : "ilk kayıt";
}

// ---------- değişiklik listesi (uygulamadaki karşılaştırmanın aynısı) ----------
const _bnkCoz = v => v.trim().split("\n").map(s => { const p = s.split("|"); return { tip: p[0], ust: p[1], birim: p[2] ? p[2].split(";") : [] }; });
const _bnkAlan = v => _bnkCoz(v).some(k => /^ALAN/.test(k.tip));
const _bnkTip = { GMY:"Genel Müdür Yardımcılığı", GB:"Grup Başkanlığı", KISI:"Genel Müdür Yardımcısı", ALAN:"Genel Müdür Yardımcılığı", ALANB:"Yönetim Başkanlığı" };
const _sade = t => String(t || "").toLocaleLowerCase("tr-TR").replace(/ı/g, "i").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
function _bnkBenzer(a, b){
  const k = s => { const x = _sade(s).replace(/\b(daire|bolum|baskanligi|yoneticiligi)\b/g, "").split(/[^a-z0-9]+/).filter(Boolean); return new Set(x); };
  const A = k(a), B = k(b); let n = 0; A.forEach(x => { if (B.has(x)) n++; });
  return n / Math.max(1, A.size + B.size - n);
}
export function bankaFark(eski, yeni){
  if (_bnkAlan(yeni) && _bnkAlan(eski)) {              // görev alanı + kişi: alan ve atama değişiklikleri
    const e = _bnkCoz(eski), y = _bnkCoz(yeni), o = [], ad = k => k.birim.join(", "), tip = k => _bnkTip[k.tip].toLocaleLowerCase("tr-TR");
    let cik = e.filter(k => !y.some(x => x.ust === k.ust)); const gel = y.filter(k => !e.some(x => x.ust === k.ust));
    y.forEach(k => { const x = e.find(z => z.ust === k.ust); if (!x) return;
      if (ad(x) !== ad(k)) o.push({ tur:"kisi", ne:"Yöneticisi değişti", ad:k.ust, kutu:ad(k), ust:k.ust, alt:`${ad(x) || "(boş)"} → ${ad(k) || "(boş)"}` });
      if (x.tip !== k.tip) o.push({ tur:"ust", ne:"Statüsü değişti", ad:k.ust, alt:`${_bnkTip[x.tip]} → ${_bnkTip[k.tip]}` }); });
    gel.forEach(k => { const x = cik.find(z => ad(z) && ad(z) === ad(k)); if (x) cik = cik.filter(z => z !== x);
      o.push(x ? { tur:"adi", ne:"Görev alanı değişti", ad:k.ust, kutu:ad(k), ust:k.ust, alt:`${ad(k)}: ${x.ust} → ${k.ust}` } : { tur:"yeni", ne:"Yeni " + tip(k), ad:k.ust, kutu:ad(k), ust:k.ust, alt:ad(k) }); });
    cik.forEach(k => o.push({ tur:"cikti", ne:"Kaldırılan " + tip(k), ad:k.ust, alt:ad(k) }));
    return o;
  }
  const L = v => _bnkCoz(v).flatMap(k => k.birim.map(b => ({ b, u:k.ust, t:k.tip }))), out = [];
  const E = L(eski), Y = L(yeni), ue = _bnkCoz(eski), uy = _bnkCoz(yeni), kisi = uy.some(k => k.tip === "KISI");
  const cikU = ue.filter(k => !uy.some(x => x.ust === k.ust)), gelU = uy.filter(k => !ue.some(x => x.ust === k.ust));
  gelU.forEach(k => out.push({ tur:"ust", ne:kisi ? "Yeni genel müdür yardımcısı" : "Yeni " + (_bnkTip[k.tip] || "üst birim").toLocaleLowerCase("tr-TR"), ad:k.ust }));
  cikU.forEach(k => out.push({ tur:"ust", ne:kisi ? "Listeden çıkan genel müdür yardımcısı" : "Kaldırılan " + (_bnkTip[k.tip] || "üst birim").toLocaleLowerCase("tr-TR"), ad:k.ust }));
  uy.forEach(k => { const o = ue.find(x => x.ust === k.ust); if (o && o.tip !== k.tip) out.push({ tur:"ust", ne:"Statüsü değişti", ad:k.ust, alt:`${_bnkTip[o.tip] || o.tip} → ${_bnkTip[k.tip] || k.tip}` }); });
  // aynı adlı birim birden çok yerde olabilir: önce aynı yerdekiler, sonra taşınanlar eşleşir
  const e = E.slice(), y = [];
  Y.forEach(r => { const i = e.findIndex(x => x.b === r.b && x.u === r.u); if (i >= 0) e.splice(i, 1); else y.push(r); });
  const kalan = [];
  y.forEach(r => { const i = e.findIndex(x => x.b === r.b); if (i >= 0) { out.push({ tur:"tasindi", ne:kisi ? "Sorumlusu değişti" : "Bağlı olduğu birim değişti", ad:r.b, ust:r.u, alt:`${e[i].u} → ${r.u}` }); e.splice(i, 1); } else kalan.push(r); });
  kalan.forEach(r => {
    let iyi = -1, p = .5;
    e.forEach((x, i) => { const s = _bnkBenzer(x.b, r.b) + (x.u === r.u ? .1 : 0); if (s >= p) { p = s; iyi = i; } });
    if (iyi >= 0) { out.push({ tur:"adi", ne:"Adı değişmiş görünüyor", ad:r.b, ust:r.u, alt:`Eski adı: ${e[iyi].b}` + (e[iyi].u !== r.u ? ` (${e[iyi].u})` : "") }); e.splice(iyi, 1); }
    else out.push({ tur:"yeni", ne:"Yeni birim", ad:r.b, ust:r.u, alt:r.u });
  });
  e.forEach(x => out.push({ tur:"cikti", ne:"Şemadan çıkan birim", ad:x.b, alt:x.u }));
  return out;
}

// ---------- e-posta ----------
// Değişiklik olduğunda depoda bir kayıt (Issue) açılır ve depo sahibi anılır; e-postayı GitHub gönderir.
// Adres bu dosyada yazmaz: GitHub hesabındaki bildirim adresi kullanılır.
const OKUNAMAYAN_GUN = 3;                                 // bir site bu kadar gün okunamazsa bir kez haber verilir
const gunFarki = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const trTarih = t => t.split("-").reverse().join(".");
const duz = t => String(t).replace(/@/g, "(at)").replace(/[\\`*_[\]<>#~|]/g, "\\$&");      // siteden gelen yazı biçim ya da etiket sayılmasın
export function posta(olay, bankalar, bugun, sahip, deneme) {
  const deg = olay.filter(o => o.liste), ok = olay.filter(o => !o.liste), p = [];
  if (!olay.length && !deneme) return null;
  deg.forEach(o => {
    p.push(`## ${o.ad}`);
    const goster = o.liste.slice(0, 100);
    [...new Set(goster.map(x => x.ne))].forEach(ne =>
      p.push(`**${ne}**\n` + goster.filter(x => x.ne === ne).map(x => `- ${duz(x.ad)}${x.alt ? ` (${duz(x.alt)})` : ""}`).join("\n")));
    if (o.liste.length > goster.length) p.push(`Ayrıca ${o.liste.length - goster.length} değişiklik daha var.`);
    p.push(`[Bankanın sayfasını aç](${o.url})`);
  });
  ok.forEach(o => p.push(`## ${o.ad}`, `Bankanın sitesi ${trTarih(o.son)} tarihinden beri okunamıyor. Kayıtlı şema korunuyor. Sayfanın adresi ya da yapısı değişmiş olabilir.`, `[Bankanın sayfasını aç](${o.url})`));
  if (!olay.length) p.push("Bu bir denemedir, hiçbir bankanın şeması değişmedi. Bu e-posta geldiyse bildirimler çalışıyor.",
    "**Takip edilen bankalar**\n" + Object.entries(SITELER).map(([k, s]) => `- ${s.ad}: son kontrol ${bankalar[k]?.sonKontrol ? trTarih(bankalar[k].sonKontrol) : "yok"}`).join("\n"));
  if (sahip) p.push(`@${sahip}`);
  const baslik = deg.length === 1 ? `${deg[0].ad} şeması değişti: ${deg[0].liste.length} değişiklik`
    : deg.length ? `${deg.length} bankanın şeması değişti: ${deg.map(o => o.ad).join(", ")}`
    : ok.length ? `${ok.map(o => o.ad).join(", ")}: site okunamıyor` : "Deneme: banka şeması bildirimleri çalışıyor";
  return { baslik: `${baslik} (${trTarih(bugun)})`, metin: p.join("\n\n") + "\n" };
}

async function indir(url) {
  let hata;
  for (let i = 0; i < 3; i++) {
    if (i) await new Promise(r => setTimeout(r, 15000 * i));
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(45000), headers: {
        "user-agent": "Mozilla/5.0 (compatible; OrgSemaTakip/1.0)", "accept": "text/html", "accept-language": "tr-TR,tr;q=0.9" } });
      if (!r.ok) throw new Error("Site HTTP " + r.status + " döndü");
      return await r.text();
    } catch (e) { hata = e.cause ? new Error(`${e.message} (${e.cause.code || e.cause.message || e.cause})`) : e; }
  }
  // Bağlantı hiç kurulamadıysa bir de curl ile denenir (bazı sitelerin sertifika zinciri eksik ya da TLS ayarı eski)
  if (!/HTTP \d/.test(hata.message)) try {
    const { stdout } = await promisify(execFile)("curl", ["-sSfL", "--compressed", "--max-time", "60", "-H", "Accept-Language: tr-TR,tr;q=0.9", "-A", "Mozilla/5.0 (compatible; OrgSemaTakip/1.0)", url], { maxBuffer: 2e7 });
    return stdout;
  } catch (e) { hata = new Error(`${hata.message}; curl: ${String(e.stderr || e.message).trim().slice(0, 120)}`); }
  throw hata;
}

export async function calistir(dosya, klasor, bugun) {
  const d = JSON.parse(await readFile(dosya, "utf8"));
  let basarili = 0; const olay = [];
  for (const [kod, s] of Object.entries(SITELER)) {
    const kayit = d.bankalar[kod] ??= { surum: [] };
    try {
      const html = klasor ? await readFile(`${klasor}/${kod}.html`, "utf8") : await indir(s.url);
      const onceki = kayit.surum.at(-1)?.veri, sonuc = isle(kayit, html, s.oku, bugun, s.enaz);
      console.log(`${kod}: ${sonuc}`);
      delete kayit.uyari;
      if (sonuc === "DEĞİŞTİ") {
        const liste = bankaFark(onceki, kayit.surum.at(-1).veri);
        if (liste.length) olay.push({ ad: s.ad, url: s.url, liste });
      }
      basarili++;
    } catch (e) {
      kayit.hata = { tarih: bugun, mesaj: String(e.message || e).slice(0, 200) };   // eski şema aynen korunur
      console.log(`${kod}: OKUNAMADI - ${kayit.hata.mesaj}`);
      if (kayit.sonKontrol && !kayit.uyari && gunFarki(kayit.sonKontrol, bugun) >= OKUNAMAYAN_GUN) {
        kayit.uyari = bugun; olay.push({ ad: s.ad, url: s.url, son: kayit.sonKontrol });
      }
    }
  }
  delete d.deneme;                                     // eski deneme kayıtları
  d.sonCalisma = bugun;
  await writeFile(dosya, JSON.stringify(d, null, 1) + "\n");
  const e = process.env.BILDIRIM && posta(olay, d.bankalar, bugun, process.env.GITHUB_REPOSITORY_OWNER, process.env.DENEME_POSTASI === "true");
  if (e) {
    await writeFile(`${process.env.BILDIRIM}/baslik.txt`, e.baslik);
    await writeFile(`${process.env.BILDIRIM}/metin.md`, e.metin);
    console.log(`e-posta: ${e.baslik}`);
  }
  return basarili;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const k = process.argv.indexOf("--klasor");
  const bugun = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const n = await calistir(new URL("./bankalar.json", import.meta.url), k > 0 ? process.argv[k + 1] : null, bugun);
  if (!n) process.exitCode = 1;      // hiçbiri okunamadıysa GitHub e-postayla uyarır
}
