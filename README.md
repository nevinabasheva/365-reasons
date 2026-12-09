# 365 Reasons PWA

## Стартиране локално

Service worker и offline кешът изискват secure context. За локална проверка използвай Python от основната папка на проекта:

```sh
cd "/Users/nevinabaheva/Documents/Untitled Project 2"
python3 -m http.server 8000
```

После отвори в браузър:

```
http://localhost:8000/PWA/
```

За iPhone инсталирай PWA от HTTPS адрес (локалният `localhost` е само за компютъра): качи папката `PWA` на HTTPS хостинг или отвори компютъра и iPhone в една мрежа с локален сървър, конфигуриран с HTTPS. В Safari на iPhone натисни Share → Add to Home Screen.

## Данни и начална дата

Посланията се четат от `data/messages.json` без промяна. Датата на първо стартиране се записва в `localStorage` на устройството. Номерът на посланието е броят календарни дни от началната дата плюс едно. След първото зареждане service worker кешира интерфейса, снимката и всички послания за offline употреба.

Иконите `icons/icon.svg` и `icons/apple-touch-icon.png` са оригинална 365 графика, подготвена за PWA и iPhone Home Screen, тъй като в Xcode ресурсите не беше открит готов app icon. `assets/CouplePhoto.jpeg` е копие на оригиналния CouplePhoto от iOS Assets.xcassets.
