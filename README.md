# Nuvio voor TizenBrew (Samsung Tizen 6 / 7 / 8)

Een volledige, zelfstandige **TizenBrew-module** waarmee je de Nuvio-ervaring (vergelijkbaar met de Nuvio Android TV-app en Stremio) direct op een Samsung Smart TV kunt gebruiken zonder aparte Tizen Studio-buildstappen.

---

## 1. Projectstructuur

```text
tizenbrew-nuvio/
├── package.json          # TizenBrew NPM/module-configuratie (packageType: "app")
├── module.json           # Uitgebreide module-specificatie, Tizen-toetscodes & DRM-info
├── index.html            # 10ft Smart TV entrypoint (geen build-stap nodig)
├── README.md             # Installatiehandleiding, beperkingen & TV-testchecklist
├── css/
│   └── tv.css            # 10ft donker thema, D-pad focusringen & overscan-marges
├── lib/
│   ├── hls.min.js        # Lokaal gebundelde HLS.js (M3U8 adaptieve streaming)
│   └── dash.all.min.js   # Lokaal gebundelde dash.js legacy UMD (MPEG-DASH voor Tizen 6/7/8)
├── assets/
│   ├── hero_scifi.jpg
│   ├── poster_nordic.jpg
│   ├── poster_cyber.jpg
│   ├── poster_alpine.jpg
│   └── avatar_cinema.jpg
└── js/
    ├── storage.js        # IndexedDB + localStorage (profielen, voortgang, cache, tokens)
    ├── tizen-keys.js     # Samsung TVInputDevice registratie + toetsenbord fallback
    ├── dpad.js           # 2D ruimtelijke D-pad navigatie & focusgeheugen
    ├── stremio-api.js    # Stremio/Nuvio addon-protocol (/manifest.json, /catalog, /meta, /stream)
    ├── player.js         # Hybride videospeler (Tizen AVPlay API + HTML5/HLS.js/dash.js)
    └── app.js            # Schermbeheer, UI-rendering, OSD, zoektoetsenbord & Trakt/Simkl-sync
```

---

## 2. Installatie op Samsung Tizen TV via TizenBrew

### Voorwaarden
- Samsung Smart TV met **Tizen 6.0 (2021), 6.5 (2022), 7.0 (2023) of 8.0 (2024+)**
- **TizenBrew** geïnstalleerd op de TV (via TizenBrew Device Manager of Tizen Studio / SDB)

### Optie A: Toevoegen als NPM-pakket of GitHub-module in TizenBrew
1. Publiceer de map `tizenbrew-nuvio` naar NPM (bijv. `tizenbrew-nuvio`) of plaats deze in een publieke GitHub-repository (`gebruiker/tizenbrew-nuvio`).
2. Open **TizenBrew** op je Samsung TV.
3. Ga naar **Module Manager** → **Add Module**.
4. Kies **NPM** (vul `tizenbrew-nuvio` in) of **GitHub** (vul `gebruiker/tizenbrew-nuvio` in).
5. Herstart TizenBrew indien gevraagd en selecteer **Nuvio** in het startmenu.

### Optie B: Lokaal laden tijdens ontwikkeling (LAN / PC)
1. Start een eenvoudige lokale webserver in de map `tizenbrew-nuvio`:
   ```bash
   npx serve -l 8080 .
   ```
2. Voeg in TizenBrew Debug/Dev-modus `http://<IP-VAN-JE-PC>:8080` toe, of kopieer de bestanden naar de lokale TizenBrew-modulemap op de TV via SDB.

---

## 3. Configuratie in de app

1. **Inloggen / Koppelen**:
   - Koppel je Nuvio-account via **Device Code** (6-cijferige koppelcode), plak een persoonlijk Nuvio/JSON-token, of start direct in **Lokale Modus** (alle gegevens blijven privé op de TV).
2. **Profielen**:
   - Maak voor elk gezinslid een eigen profiel aan (inclusief optionele 4-cijferige pincode). Kijklijsten, afspeelvoortgang en ondertitelvoorkeuren worden per profiel opgeslagen.
3. **Addons toevoegen**:
   - Ga naar **Addons** en voer een geldige Stremio/Nuvio `manifest.json`-URL in (bijvoorbeeld `https://v3-cinemeta.strem.io/manifest.json` of je eigen zelf-gehoste addon / Debrid-addon).
   - Alleen legitieme HTTP/HTTPS-, HLS- (`.m3u8`), DASH- (`.mpd`) of door de gebruiker geconfigureerde Debrid/streaming-bronnen worden verwerkt.
4. **Trakt / Simkl & CORS-proxy**:
   - Onder **Instellingen** kun je Trakt of Simkl koppelen via Device Code / API-token en optioneel een eigen **CORS-proxy URL** instellen (bijv. een lokale TizenBrew Node-service) voor addons die geen `Access-Control-Allow-Origin: *` meesturen.

---

## 4. Bekende beperkingen op Tizen 6 / 7 / 8

1. **Widevine DRM-beperkingen**:
   - Binnen een TizenBrew WebView/WebEngine is browser-EME (`requestMediaKeySystemAccess` voor Widevine L1) vaak geblokkeerd of beperkt tot softwarematige L3 zonder geldige Samsung Partner-handtekening.
   - `player.js` detecteert automatisch `webapis.avplay`. Op echte Tizen TV's kan `AVPlay` PlayReady/Widevine DRM wel hardwarematig decoderen mits een geldige `LICENSE_SERVER_URL` is meegegeven; onbeschermde HLS/DASH/MP4-streams werken altijd zowel via AVPlay als HTML5.
2. **4K / HEVC (H.265) / Dolby Digital+ (EAC3)**:
   - De HTML5 `<video>`-tag in Tizen 6 Chromium mist soms native AC3/EAC3 audio-ondersteuning of heeft hogere CPU-belasting bij 4K MKV-containers.
   - Gebruik daarom op de TV bij voorkeur de modus **Automatisch (AVPlay eerst)** zodat `webapis.avplay` de hardwaredecoder van de Samsung SoC gebruikt.
3. **Torrents / P2P-infoHashes**:
   - Een Samsung Tizen TV-browser kan geen directe BitTorrent/UDP-verbindingen openen. Als een addon een `infoHash` retourneert zonder directe `url`, moet de gebruiker een legitieme Debrid-addon of eigen thuisserver/streaming-bridge configureren.
4. **CORS op externe addons**:
   - Sommige community-addons sturen geen CORS-headers mee. Gebruik in dat geval de **CORS Proxy URL** in *Instellingen* (bijv. gehost in je lokale netwerk).

---

## 5. Testchecklist op Samsung Smart TV

- [ ] **Start & Toetsen**: Reageert de app op Omhoog/Omlaag/Links/Rechts, Enter/OK, Terug (`10009`) en Rood/Groen/Geel/Blauw?
- [ ] **Overscan & Leesbaarheid**: Blijven alle titels en focusringen binnen de veilige 48px-marge op 1080p/4K?
- [ ] **Login & Profielen**: Blijven gekozen profiel, pincode en tokens bewaard na volledig afsluiten en opnieuw openen van TizenBrew?
- [ ] **Addon-protocol**: Laadt **Home** rijen van Cinemeta of eigen `/manifest.json` zonder de UI te blokkeren?
- [ ] **Zoeken**: Werkt het on-screen D-pad toetsenbord vloeiend zonder focus te verliezen?
- [ ] **Detailpagina**: Tonen series alle seizoenen en afleveringen, en toont **Hervatten** de juiste tijd?
- [ ] **Speler (HLS & DASH)**: Start zowel een `.m3u8` (HLS) als `.mpd` (DASH) stream? Werken pauzeren, +10s/-10s scrubben, ondertitelwissel, audiotrackwissel en kwaliteitswissel?
- [ ] **Volgende aflevering**: Verschijnt de aftelkaart automatisch aan het einde van een serie-aflevering?
- [ ] **Foutafhandeling**: Toont de speler een duidelijke foutmelding met terugkeerknop bij een verbroken netwerkverbinding of defecte stream-URL?
