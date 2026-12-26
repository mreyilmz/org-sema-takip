// Bankaların sitelerinde yayımlanan organizasyon şemalarını okur (Ziraat, Halkbank, İş Bankası, Garanti BBVA, Yapı Kredi),
// son kayıtla karşılaştırır ve bankalar.json dosyasını günceller. Ek kütüphane gerekmez (Node 20+).
//   node oku.mjs                 siteleri okur
//   node oku.mjs --klasor ornek  siteler yerine ornek/ziraat.html, halkbank.html, isbank.html okunur (deneme)
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

export const SITELER = {
  ziraat:   { url: "https://www.ziraatbank.com.tr/tr/bankamiz/hakkimizda/organizasyon-yapimiz/genel-mudurluk", oku: ziraat },
  halkbank: { url: "https://www.halkbank.com.tr/tr/bankamiz/bizi-taniyin/organizasyon-yapisi", oku: halkbank },
  isbank:   { url: "https://www.isbank.com.tr/bankamizi-taniyin/organizasyon-yapisi", oku: isbank },
  // Bu iki banka yalnızca genel müdür yardımcılığı düzeyini yayımlıyor (alan + kişi)
  garanti:  { url: "https://www.garantibbva.com.tr/organizasyon-yapisi/genel-mudurluk-organizasyonumuz", oku: garanti, enaz: 5 },
  yapikredi:{ url: "https://www.yapikrediinvestorrelations.com/tr/yapi-kredi-hakkinda/akordiyon-liste/ust-yonetim/268/0/0", oku: yapikredi, enaz: 7 }
};

// 🧪 Eklenecek bankalar: önce GitHub'dan okunup okunmadıkları denenir. Sayfanın yazısı bankalar.json içindeki
//    "deneme" bölümüne bir kez kaydedilir; uygulama bu bölümü kullanmaz. Okuyucuları yazılınca bölüm kaldırılacak.
export const DENEME = {
  akbank:         "https://www.akbankinvestorrelations.com/tr/kurumsal-Yonetim/detay/Organizasyon-yapisi/489/918/0",
  akbank_yonetim: "https://www.akbankinvestorrelations.com/tr/kurumsal-yonetim/liste/ust-yonetim/287/874/0"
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
  let basarili = 0;
  for (const [kod, s] of Object.entries(SITELER)) {
    const kayit = d.bankalar[kod] ??= { surum: [] };
    try {
      const html = klasor ? await readFile(`${klasor}/${kod}.html`, "utf8") : await indir(s.url);
      console.log(`${kod}: ${isle(kayit, html, s.oku, bugun, s.enaz)}`);
      basarili++;
    } catch (e) {
      kayit.hata = { tarih: bugun, mesaj: String(e.message || e).slice(0, 200) };   // eski şema aynen korunur
      console.log(`${kod}: OKUNAMADI - ${kayit.hata.mesaj}`);
    }
  }
  d.deneme = Object.fromEntries(Object.entries(d.deneme || {}).filter(([k]) => DENEME[k]));
  if (!klasor) for (const [kod, url] of Object.entries(DENEME)) {
    if (d.deneme[kod]?.html && d.deneme[kod].url === url) continue;                 // bir kez okunması yeterli
    try {
      const html = govde(await indir(url)).replace(/<svg\b[\s\S]*?<\/svg>/gi, m => /<text\b/i.test(m) ? m : " ").replace(/\s+/g, " ");
      d.deneme[kod] = { tarih: bugun, url, boy: html.length, html: html.slice(0, 250000) };
      console.log(`${kod} (deneme): okundu, ${html.length} karakter`);
    } catch (e) {
      d.deneme[kod] = { tarih: bugun, url, hata: String(e.message || e).slice(0, 200) };
      console.log(`${kod} (deneme): OKUNAMADI - ${d.deneme[kod].hata}`);
    }
  }
  if (!Object.keys(d.deneme).length) delete d.deneme;
  d.sonCalisma = bugun;
  await writeFile(dosya, JSON.stringify(d, null, 1) + "\n");
  return basarili;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const k = process.argv.indexOf("--klasor");
  const bugun = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Istanbul" });
  const n = await calistir(new URL("./bankalar.json", import.meta.url), k > 0 ? process.argv[k + 1] : null, bugun);
  if (!n) process.exitCode = 1;      // hiçbiri okunamadıysa GitHub e-postayla uyarır
}
