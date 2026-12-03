# Serula Nesting Pro — Windows

Sürüm 0.1.19. Windows 10/11 x64 için çevrim içi masaüstü başlatıcısı. Edge'in uygulama modunda resmi https://serula.site/ adresini açar. Bağımsız/offline nesting motoru değildir. Mevcut web hesabı, lisans, ihracat yetkileri, DXF ve WASM kodu değiştirilmez. Edge ve internet gerekir. Mevcut Windows aktarım köprüsü ayrı olarak kurulabilir.

## Kullanım

Güncel web sürümünü açar; plaka ölçüleri, hesap, lisans, Serula AI ve DXF özellikleri sunucudaki web sürümünden gelir. Gemini ve CorelDRAW aktarımı ayrıca ilgili izinleri ve çalışan yerel Bridge'i gerektirir.

GitHub Actions > Serula Windows desktop > başarılı çalışma > Serula-Windows-x64 artifact ZIP dosyasını indirin ve çıkarın. Serula.exe taşınabilir olarak çalışır. İsteğe bağlı olarak PowerShell'de Install-Serula.ps1 çalıştırarak kullanıcıya özel masaüstü ve Başlat menüsü kısayollarını oluşturun. Uninstall-Serula.ps1 bunları kaldırır; hesap ve köprü verileri korunur. İmzalanmamış test derlemesi SmartScreen uyarısı gösterebilir; kurumsal imzalama bu PR kapsamı dışındadır.

## Derleme

Windows üzerinde .NET 10 SDK ile:

```powershell
dotnet publish desktop/Serula.Desktop.csproj -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -p:IncludeNativeLibrariesForSelfExtract=true -o desktop/publish
```

## Kabul kontrolü (manuel)

- Windows 10/11: başlatma, yeniden açma, kısayollar, kaldırma.
- Google/e-posta oturum açma, hesap ve kredi bilgileri.
- DXF içe aktarma, nesting, zoom, klavye ve yetkili dışa aktarma.
- Mevcut yerel aktarım köprüsüyle Corel/CAD aktarımı.
- İnternet kesintisinde Edge hata ekranı ve bağlantı geri geldiğinde yeniden deneme.

CI yalnızca derleme ve başlatıcının sabit URL self-testini doğrular; yukarıdaki uçtan uca kontroller ayrıca gereklidir.
