# Lumorca Live Preview

Statik web sitelerini ve Vite uygulamalarını masaüstü VS Code'da kaynak kodun yanında etkileşimli olarak açın.

[İngilizce kılavuz](README.md) · [Windows kabul listesi](docs/windows-acceptance.md)

## Kurulum ve kullanım

1. VS Code 1.95 veya daha yeni bir sürümde **Extensions → … → Install from VSIX…** ile `lumorca-live-preview-0.1.0.vsix` dosyasını kurun.
2. Yerel proje klasörünü açın. İçeriğine güveniyorsanız çalışma alanına güven verin.
3. Komut paletinden **Lumorca: Open Live Preview** komutunu çalıştırın.
4. Statik `index.html` dosyasını sunmayı, Vite'ı başlatmayı veya çalışan bir yerel sunucuya bağlanmayı seçin. Vite için önce proje bağımlılıklarını kurun ve terminal komutunu açıkça onaylayın.

**Refresh** giriş sayfasını yeniler. **Open in Browser** aynı adresi harici tarayıcıda açar. **Lumorca: Restart Live Preview** eklentiye ait sunucuyu yeniden başlatır. Mevcut sunucuya bağlanıldığında yeniden bağlanır.

Masaüstü, tablet, telefon ve özel görünüm boyutları bulunur. **Landscape** yatay görünüm, **Fit to panel** panele sığdırma sağlar. Gösterilen ölçüler CSS pikselidir. Statik önizleme dosyalar kaydedildiğinde yenilenir. Vite, uygulama desteklediğinde HMR kullanır. Tam yenileme gerekirse `lumorca.viteReload` ayarını açın.

## Görsel geri bildirim ve ajanla paylaşım

1. Önizlemede **Visual feedback** panelini açın. **Select region** ile sürükleyerek bölge seçin veya X, Y, genişlik ve yüksekliği CSS pikseli olarak girin. Bölge seçimi köprü gerektirmez.
2. Öğe seçimi için uygulamanın geliştirme sayfasına köprüyü ekleyin ve **Enable element selection** düğmesine basın. İmleci öğenin üzerinde gezdirin, tıklayarak numaralı seçimi ekleyin. Escape ile normal etkileşime dönün.
3. Her seçime ayrı bir talimat yazın. **New request** ile bağımsız bir taslak açabilir, bölgeleri yeniden boyutlandırabilir veya seçimleri kaldırabilirsiniz.
4. **Review request** ile Markdown metnini gözden geçirin. **Copy Markdown** ile kopyalayıp istediğiniz kodlama ajanına kendiniz yapıştırın. Türkçe karakterler ve emoji korunur. Ajanın yaptığı değişiklikleri canlı önizlemede izleyebilirsiniz.

**Lumorca: Export Visual Selection Bridge** komutuyla yeni bir yerel dosya seçin. Köprüyü yalnızca geliştirme sayfasında yükleyin. Depodaki örnekler için depo kökünde `npm run samples:bridge` çalıştırın. Vite örneği köprüyü yalnızca geliştirme sunucusunda yükler. HMR sonrasında eşleşmeyi kolaylaştırmak için öğeye benzersiz ve herkese açık bir `data-lumorca-key` değeri verin. Hassas alt ağaçları `data-lumorca-private` ile hariç tutun. Tam sayfa yenilemesinde köprüyü tekrar etkinleştirin. Eski seçimler taslakta uyarıyla gösterilir.

## Sorun giderme

- **Proje bulunamadı:** `index.html` veya Vite'ın `package.json` dosyasını içeren klasörü açın.
- **Port dolu:** `lumorca.port` ayarını değiştirin veya çalışan sunucuya bağlanın.
- **Vite başlamadı:** **Lumorca Vite** terminalini ve **Lumorca Live Preview** çıktı kanalını kontrol edin. Entegre terminalde kabuk entegrasyonu kullanılabilir olmalıdır. Vite'ı kendiniz başlatıp yerel adresine de bağlanabilirsiniz.
- **Boş panel:** Sitenin gömme politikası veya başka kökene yönlendirme önizlemeyi engelleyebilir. **Open in Browser** seçeneğini kullanın.
- **Bağlantı kurulamadı:** Doğrudan erişilebilen `localhost`, `127.0.0.1` veya `[::1]` adresini girin. HTTPS sertifikası güvenilir olmalıdır.

Eklenti yerel çalışır ve hesap ya da telemetri kullanmaz. İlk hedef Windows masaüstü VS Code'dur.
