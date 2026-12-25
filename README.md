# Banka organizasyon şemaları takibi

Ziraat Bankası, Halkbank ve İş Bankası'nın sitelerinde herkese açık yayımlanan organizasyon şemalarını
her gün okur. Değişiklik varsa yeni hali tarihiyle `bankalar.json` dosyasına ekler.

- `oku.mjs`: siteleri okuyan ve karşılaştıran program
- `bankalar.json`: kayıtlı şemalar ve son kontrol tarihi
- `.github/workflows/gunluk.yml`: her sabah çalıştıran görev

Elle çalıştırmak için: **Actions → Banka şemalarını oku → Run workflow**

Bir site okunamazsa eski kayıt korunur. Üç site birden okunamazsa görev kırmızı görünür.
