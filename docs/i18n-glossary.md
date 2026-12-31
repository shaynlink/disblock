# Translation glossary

How Disblock reads in each of the 29 languages translated from the English of the code
(`web/src/i18n/<code>/<domain>.json`, see [i18n.md](i18n.md)). A new or changed text keeps
these words, so that one term does not turn into two across the dashboard, the editor and the
site.

## Every language

- **Never translated:** Disblock, Discord, the plan names (Free, Nano, Starter,
  Pro, Ultra, Max), DCU (the unit the plans count, neither declined nor
  pluralised), “Made with Disblock”, what is between backticks,
  `{placeholders}`, link targets, the `[[kind:` of an inline block, Markdown, emojis, HTTP, JSON, API, URL, ID.
- **Messages:** `{name}` and `{name, number}` stay as they are. In a `plural` or a `select`,
  only the text of the options is translated. A plural offers the categories of the
  language (`one`, `few`, `many`, `other`…; only `other` in Chinese, Japanese, Korean, Thai,
  Vietnamese and Indonesian), and may add `=0` or `=1`.
- **Numbers written in a sentence,** such as “1,000 DCU”, take the language's separators.
- **Quotation marks** are the language's in prose, straight `"` in code.
- **Labels** (buttons, menu items, block names) are short and in the imperative or noun form
  the language's apps use; sentences end with the language's punctuation.

## Terms

The French column is the code's own French.

| English | fr | id | da | de | es-ES | es-419 | hr | it | lt | hu |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| you | vous | kamu | du | du | tú | tú | vi | tu | jūs | te |
| block | bloc | blok | blok | Block | bloque | bloque | blok | blocco | blokas | blokk |
| trigger | déclencheur | pemicu | trigger | Auslöser | disparador | disparador | okidač | trigger | trigeris | eseményindító |
| subflow | sous-flux | subflow | delflow | Unterablauf | subflujo | subflujo | podtijek | sotto-flusso | posrautis | alfolyamat |
| slash command | commande slash | perintah slash | slash-kommando | Slash-Befehl | comando de barra | comando de barra | slash naredba | comando slash | slash komanda | perjeles parancs |
| select menu | menu de sélection | menu pilihan | valgmenu | Auswahlmenü | menú de selección | menú de selección | izbornik odabira | menu di selezione | pasirinkimo meniu | választómenü |
| modal (form) | formulaire | formulir | formular | Formular | formulario | formulario | obrazac | modulo | forma | űrlap |
| embed | embed | embed | embed | Embed | embed | embed | embed | embed | embed | embed |
| image (canvas) | image | gambar | billede | Bild | imagen | imagen | slika | immagine | paveikslėlis | kép |
| template | modèle | templat | skabelon | Vorlage | plantilla | plantilla | predložak | modello | šablonas | sablon |
| draft | brouillon | draf | kladde | Entwurf | borrador | borrador | skica | bozza | juodraštis | piszkozat |
| deploy | déployer | deploy | udrulle | bereitstellen | desplegar | desplegar | implementirati | distribuire | diegti | telepíteni |
| environment | environnement | lingkungan | miljø | Umgebung | entorno | entorno | okruženje | ambiente | aplinka | környezet |
| production | production | produksi | produktion | Produktion | producción | producción | produkcija | produzione | produkcinė | éles |
| dashboard | tableau de bord | dasbor | kontrolpanel | Dashboard | panel | panel | nadzorna ploča | dashboard | valdymo skydelis | irányítópult |
| workspace | espace de travail | ruang kerja | arbejdsområde | Arbeitsbereich | espacio de trabajo | espacio de trabajo | radni prostor | area di lavoro | darbo sritis | munkaterület |
| plan | offre | paket | abonnement | Tarif | plan | plan | plan | piano | planas | csomag |
| credits | crédits | kredit | kreditter | Guthaben | créditos | créditos | krediti | crediti | kreditai | kredit |
| run (an execution) | exécution | eksekusi | kørsel | Ausführung | ejecución | ejecución | izvršavanje | esecuzione | vykdymas | futtatás |
| saved variable | variable conservée | variabel tersimpan | gemt variabel | gespeicherte Variable | variable guardada | variable guardada | spremljena varijabla | variabile salvata | išsaugotas kintamasis | mentett változó |
| placeholder | placeholder | placeholder | pladsholder | Platzhalter | marcador | marcador | rezervirano mjesto | segnaposto | vietaženklis | helyőrző |
| server | serveur | server | server | Server | servidor | servidor | server | server | serveris | szerver |
| channel | salon | saluran | kanal | Kanal | canal | canal | kanal | canale | kanalas | csatorna |
| thread | fil | utas | tråd | Thread | hilo | hilo | nit | thread | gija | szál |
| role | rôle | peran | rolle | Rolle | rol | rol | uloga | ruolo | rolė | rang |
| member | membre | anggota | medlem | Mitglied | miembro | miembro | član | membro | narys | tag |
| owner | propriétaire | pemilik | ejer | Besitzer | propietario | dueño | vlasnik | proprietario | savininkas | tulajdonos |
| history | historique | riwayat | historik | Verlauf | historial | historial | povijest | cronologia | istorija | előzmények |
| cooldown | cooldown | cooldown | cooldown | Cooldown | cooldown | cooldown | cooldown | cooldown | laukimo laikas | várakozási idő |
| scheduled task | tâche programmée | tugas terjadwal | planlagt opgave | geplante Aufgabe | tarea programada | tarea programada | zakazani zadatak | attività pianificata | suplanuota užduotis | ütemezett feladat |

| English | nl | no | pl | pt-BR | ro | fi | sv-SE | vi | tr |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| you | je | du | ty | você | tu | sinä | du | bạn | sen |
| block | blok | blokk | blok | bloco | bloc | lohko | block | khối | blok |
| trigger | trigger | utløser | wyzwalacz | gatilho | declanșator | laukaisin | utlösare | trình kích hoạt | tetikleyici |
| subflow | subflow | delflyt | podprzepływ | subfluxo | subflux | aliprosessi | delflöde | luồng con | alt akış |
| slash command | slash-opdracht | slash-kommando | polecenie slash | comando de barra | comandă slash | slash-komento | slash-kommando | lệnh slash | slash komutu |
| select menu | selectiemenu | valgmeny | menu wyboru | menu de seleção | meniu de selecție | valintavalikko | valmeny | menu chọn | seçim menüsü |
| modal (form) | formulier | skjema | formularz | formulário | formular | lomake | formulär | biểu mẫu | form |
| embed | embed | embed | embed | embed | embed | upotus | embed | embed | embed |
| image (canvas) | afbeelding | bilde | obraz | imagem | imagine | kuva | bild | hình ảnh | görsel |
| template | sjabloon | mal | szablon | modelo | șablon | pohja | mall | mẫu | şablon |
| draft | concept | utkast | wersja robocza | rascunho | ciornă | luonnos | utkast | bản nháp | taslak |
| deploy | uitrollen | rulle ut | wdrożyć | implantar | implementa | ottaa käyttöön | driftsätta | triển khai | dağıtmak |
| environment | omgeving | miljø | środowisko | ambiente | mediu | ympäristö | miljö | môi trường | ortam |
| production | productie | produksjon | produkcja | produção | producție | tuotanto | produktion | chính thức | canlı |
| dashboard | dashboard | kontrollpanel | panel | painel | panou de control | hallintapaneeli | kontrollpanel | bảng điều khiển | panel |
| workspace | werkruimte | arbeidsområde | obszar roboczy | área de trabalho | spațiu de lucru | työtila | arbetsyta | không gian làm việc | çalışma alanı |
| plan | abonnement | abonnement | plan | plano | plan | paketti | abonnemang | gói | plan |
| credits | tegoed | kreditter | kredyty | créditos | credite | krediitit | krediter | tín dụng | kredi |
| run (an execution) | uitvoering | kjøring | wykonanie | execução | execuție | suoritus | körning | lượt chạy | çalıştırma |
| saved variable | opgeslagen variabele | lagret variabel | zapisana zmienna | variável salva | variabilă salvată | tallennettu muuttuja | sparad variabel | biến đã lưu | kayıtlı değişken |
| placeholder | placeholder | plassholder | symbol zastępczy | placeholder | substituent | paikkamerkki | platshållare | placeholder | yer tutucu |
| server | server | server | serwer | servidor | server | palvelin | server | máy chủ | sunucu |
| channel | kanaal | kanal | kanał | canal | canal | kanava | kanal | kênh | kanal |
| thread | thread | tråd | wątek | tópico | fir | ketju | tråd | chủ đề | alt başlık |
| role | rol | rolle | rola | cargo | rol | rooli | roll | vai trò | rol |
| member | lid | medlem | członek | membro | membru | jäsen | medlem | thành viên | üye |
| owner | eigenaar | eier | właściciel | dono | proprietar | omistaja | ägare | chủ sở hữu | sahip |
| history | geschiedenis | historikk | historia | histórico | istoric | historia | historik | lịch sử | geçmiş |
| cooldown | cooldown | cooldown | cooldown | cooldown | cooldown | odotusaika | cooldown | thời gian hồi | bekleme süresi |
| scheduled task | geplande taak | planlagt oppgave | zaplanowane zadanie | tarefa agendada | sarcină programată | ajastettu tehtävä | schemalagd uppgift | tác vụ đã lên lịch | zamanlanmış görev |

| English | cs | el | bg | ru | uk | hi | th |
| --- | --- | --- | --- | --- | --- | --- | --- |
| you | vy | εσείς | вие | вы | ви | आप | (neutral) |
| block | blok | μπλοκ | блок | блок | блок | ब्लॉक | บล็อก |
| trigger | spouštěč | ενεργοποιητής | тригер | триггер | тригер | ट्रिगर | ทริกเกอร์ |
| subflow | podtok | υπο-ροή | подпоток | подпоток | підпотік | सबफ़्लो | โฟลว์ย่อย |
| slash command | slash příkaz | εντολή slash | slash команда | слеш-команда | слеш-команда | स्लैश कमांड | คำสั่งสแลช |
| select menu | výběrová nabídka | μενού επιλογής | меню за избор | меню выбора | меню вибору | सेलेक्ट मेनू | เมนูตัวเลือก |
| modal (form) | formulář | φόρμα | формуляр | форма | форма | फ़ॉर्म | ฟอร์ม |
| embed | embed | embed | embed | эмбед | ембед | एम्बेड | เอ็มเบด |
| image (canvas) | obrázek | εικόνα | изображение | изображение | зображення | इमेज | รูปภาพ |
| template | šablona | πρότυπο | шаблон | шаблон | шаблон | टेम्पलेट | เทมเพลต |
| draft | koncept | πρόχειρο | чернова | черновик | чернетка | ड्राफ़्ट | ฉบับร่าง |
| deploy | nasadit | αναπτύσσω | внедрявам | развернуть | розгорнути | डिप्लॉय करना | ดีพลอย |
| environment | prostředí | περιβάλλον | среда | окружение | середовище | एनवायरनमेंट | สภาพแวดล้อม |
| production | produkce | παραγωγή | продукция | продакшен | продакшн | प्रोडक्शन | โปรดักชัน |
| dashboard | ovládací panel | πίνακας ελέγχου | табло за управление | панель управления | панель керування | डैशबोर्ड | แดชบอร์ด |
| workspace | pracovní plocha | χώρος εργασίας | работно пространство | рабочая область | робоча область | वर्कस्पेस | พื้นที่ทำงาน |
| plan | tarif | πρόγραμμα | план | тариф | тариф | प्लान | แพ็กเกจ |
| credits | kredity | πιστώσεις | кредити | кредиты | кредити | क्रेडिट | เครดิต |
| run (an execution) | spuštění | εκτέλεση | изпълнение | запуск | запуск | रन | การรัน |
| saved variable | uložená proměnná | αποθηκευμένη μεταβλητή | запазена променлива | сохранённая переменная | збережена змінна | सेव किया गया वेरिएबल | ตัวแปรที่บันทึกไว้ |
| placeholder | zástupný symbol | placeholder | заместител | плейсхолдер | плейсхолдер | प्लेसहोल्डर | ตัวยึดตำแหน่ง |
| server | server | διακομιστής | сървър | сервер | сервер | सर्वर | เซิร์ฟเวอร์ |
| channel | kanál | κανάλι | канал | канал | канал | चैनल | ช่อง |
| thread | vlákno | νήμα | нишка | ветка | гілка | थ्रेड | เธรด |
| role | role | ρόλος | роля | роль | роль | रोल | บทบาท |
| member | člen | μέλος | член | участник | учасник | सदस्य | สมาชิก |
| owner | majitel | κάτοχος | собственик | владелец | власник | मालिक | เจ้าของ |
| history | historie | ιστορικό | история | история | історія | इतिहास | ประวัติ |
| cooldown | cooldown | cooldown | cooldown | кулдаун | кулдаун | कूलडाउन | คูลดาวน์ |
| scheduled task | naplánovaná úloha | προγραμματισμένη εργασία | планирана задача | запланированная задача | заплановане завдання | शेड्यूल किया गया टास्क | งานที่ตั้งเวลาไว้ |

| English | zh-CN | ja | zh-TW | ko |
| --- | --- | --- | --- | --- |
| you | 你 | (polite, です・ます) | 你 | (polite, 합니다) |
| block | 积木 | ブロック | 積木 | 블록 |
| trigger | 触发器 | トリガー | 觸發器 | 트리거 |
| subflow | 子流程 | サブフロー | 子流程 | 서브플로 |
| slash command | 斜杠命令 | スラッシュコマンド | 斜線指令 | 슬래시 명령어 |
| select menu | 选择菜单 | セレクトメニュー | 選擇選單 | 선택 메뉴 |
| modal (form) | 表单 | フォーム | 表單 | 양식 |
| embed | 嵌入 | 埋め込み | 嵌入 | 임베드 |
| image (canvas) | 图片 | 画像 | 圖片 | 이미지 |
| template | 模板 | テンプレート | 範本 | 템플릿 |
| draft | 草稿 | 下書き | 草稿 | 초안 |
| deploy | 部署 | デプロイ | 部署 | 배포 |
| environment | 环境 | 環境 | 環境 | 환경 |
| production | 生产 | 本番 | 正式 | 프로덕션 |
| dashboard | 控制面板 | ダッシュボード | 控制台 | 대시보드 |
| workspace | 工作区 | ワークスペース | 工作區 | 작업 공간 |
| plan | 套餐 | プラン | 方案 | 요금제 |
| credits | 额度 | クレジット | 點數 | 크레딧 |
| run (an execution) | 运行 | 実行 | 執行 | 실행 |
| saved variable | 已保存变量 | 保存済み変数 | 已儲存變數 | 저장된 변수 |
| placeholder | 占位符 | プレースホルダー | 預留位置 | 플레이스홀더 |
| server | 服务器 | サーバー | 伺服器 | 서버 |
| channel | 频道 | チャンネル | 頻道 | 채널 |
| thread | 子区 | スレッド | 討論串 | 스레드 |
| role | 身份组 | ロール | 身分組 | 역할 |
| member | 成员 | メンバー | 成員 | 멤버 |
| owner | 所有者 | オーナー | 擁有者 | 소유자 |
| history | 历史记录 | 履歴 | 歷史紀錄 | 기록 |
| cooldown | 冷却 | クールダウン | 冷卻 | 쿨다운 |
| scheduled task | 定时任务 | スケジュールタスク | 排程任務 | 예약 작업 |

## Block categories and tickets

The names of the editor's categories, as any text that quotes one writes them, and the word for a
support ticket, which is a request and never an admission ticket.

- **id** — Commands & clicks = Perintah & klik; Events = Event; Logic = Logika; Control = Kontrol; Subflows & tasks = Subflow & tugas; Variables = Variabel; Discord info = Info Discord; Text = Teks; Numbers = Angka; Lists = Daftar; Objects & JSON = Objek & JSON; Dates & times = Tanggal & waktu; Messages = Pesan; Embeds = Embed; Buttons, menus & forms = Tombol, menu & formulir; Channels & threads = Saluran & utas; Roles & server = Peran & server; Moderation = Moderasi; Invites & scheduled events = Undangan & acara terjadwal; HTTP & webhooks = HTTP & webhook; Notes & debugging = Catatan & debugging; (support) ticket = tiket
- **da** — Commands & clicks = Kommandoer og klik; Events = Hændelser; Logic = Logik; Control = Kontrol; Subflows & tasks = Delflow og opgaver; Variables = Variabler; Discord info = Discord-info; Text = Tekst; Numbers = Tal; Lists = Lister; Objects & JSON = Objekter og JSON; Dates & times = Datoer og tidspunkter; Messages = Beskeder; Embeds = Embeds; Buttons, menus & forms = Knapper, menuer og formularer; Channels & threads = Kanaler og tråde; Roles & server = Roller og server; Moderation = Moderation; Invites & scheduled events = Invitationer og planlagte begivenheder; HTTP & webhooks = HTTP og webhooks; Notes & debugging = Noter og fejlfinding; (support) ticket = ticket
- **de** — Commands & clicks = Befehle & Klicks; Events = Ereignisse; Logic = Logik; Control = Steuerung; Subflows & tasks = Unterabläufe & Aufgaben; Variables = Variablen; Discord info = Discord-Infos; Text = Text; Numbers = Zahlen; Lists = Listen; Objects & JSON = Objekte & JSON; Dates & times = Datum & Uhrzeit; Messages = Nachrichten; Embeds = Embeds; Buttons, menus & forms = Schaltflächen, Menüs & Formulare; Channels & threads = Kanäle & Threads; Roles & server = Rollen & Server; Moderation = Moderation; Invites & scheduled events = Einladungen & geplante Events; HTTP & webhooks = HTTP & Webhooks; Notes & debugging = Notizen & Fehlersuche; (support) ticket = Ticket
- **es-ES** — Commands & clicks = Comandos y clics; Events = Eventos; Logic = Lógica; Control = Control; Subflows & tasks = Subflujos y tareas; Variables = Variables; Discord info = Datos de Discord; Text = Texto; Numbers = Números; Lists = Listas; Objects & JSON = Objetos y JSON; Dates & times = Fechas y horas; Messages = Mensajes; Embeds = Embeds; Buttons, menus & forms = Botones, menús y formularios; Channels & threads = Canales e hilos; Roles & server = Roles y servidor; Moderation = Moderación; Invites & scheduled events = Invitaciones y eventos programados; HTTP & webhooks = HTTP y webhooks; Notes & debugging = Notas y depuración; (support) ticket = ticket
- **es-419** — Commands & clicks = Comandos y clics; Events = Eventos; Logic = Lógica; Control = Control; Subflows & tasks = Subflujos y tareas; Variables = Variables; Discord info = Datos de Discord; Text = Texto; Numbers = Números; Lists = Listas; Objects & JSON = Objetos y JSON; Dates & times = Fechas y horas; Messages = Mensajes; Embeds = Embeds; Buttons, menus & forms = Botones, menús y formularios; Channels & threads = Canales e hilos; Roles & server = Roles y servidor; Moderation = Moderación; Invites & scheduled events = Invitaciones y eventos programados; HTTP & webhooks = HTTP y webhooks; Notes & debugging = Notas y depuración; (support) ticket = ticket
- **hr** — Commands & clicks = Naredbe i klikovi; Events = Događaji; Logic = Logika; Control = Upravljanje; Subflows & tasks = Podtijekovi i zadaci; Variables = Varijable; Discord info = Discord podaci; Text = Tekst; Numbers = Brojevi; Lists = Popisi; Objects & JSON = Objekti i JSON; Dates & times = Datumi i vremena; Messages = Poruke; Embeds = Embedi; Buttons, menus & forms = Gumbi, izbornici i obrasci; Channels & threads = Kanali i niti; Roles & server = Uloge i server; Moderation = Moderacija; Invites & scheduled events = Pozivnice i zakazani događaji; HTTP & webhooks = HTTP i webhookovi; Notes & debugging = Bilješke i otklanjanje pogrešaka; (support) ticket = tiket
- **it** — Commands & clicks = Comandi e clic; Events = Eventi; Logic = Logica; Control = Controllo; Subflows & tasks = Sotto-flussi e attività; Variables = Variabili; Discord info = Info Discord; Text = Testo; Numbers = Numeri; Lists = Liste; Objects & JSON = Oggetti e JSON; Dates & times = Date e ore; Messages = Messaggi; Embeds = Embed; Buttons, menus & forms = Pulsanti, menu e moduli; Channels & threads = Canali e thread; Roles & server = Ruoli e server; Moderation = Moderazione; Invites & scheduled events = Inviti ed eventi programmati; HTTP & webhooks = HTTP e webhook; Notes & debugging = Note e debug; (support) ticket = ticket
- **lt** — Commands & clicks = Komandos ir paspaudimai; Events = Įvykiai; Logic = Logika; Control = Valdymas; Subflows & tasks = Posraučiai ir užduotys; Variables = Kintamieji; Discord info = Discord informacija; Text = Tekstas; Numbers = Skaičiai; Lists = Sąrašai; Objects & JSON = Objektai ir JSON; Dates & times = Datos ir laikas; Messages = Žinutės; Embeds = Embedai; Buttons, menus & forms = Mygtukai, meniu ir formos; Channels & threads = Kanalai ir gijos; Roles & server = Rolės ir serveris; Moderation = Moderavimas; Invites & scheduled events = Kvietimai ir suplanuoti renginiai; HTTP & webhooks = HTTP ir webhook; Notes & debugging = Pastabos ir derinimas; (support) ticket = tiketas
- **hu** — Commands & clicks = Parancsok és kattintások; Events = Események; Logic = Logika; Control = Vezérlés; Subflows & tasks = Alfolyamatok és feladatok; Variables = Változók; Discord info = Discord-adatok; Text = Szöveg; Numbers = Számok; Lists = Listák; Objects & JSON = Objektumok és JSON; Dates & times = Dátumok és időpontok; Messages = Üzenetek; Embeds = Embedek; Buttons, menus & forms = Gombok, menük és űrlapok; Channels & threads = Csatornák és szálak; Roles & server = Rangok és szerver; Moderation = Moderálás; Invites & scheduled events = Meghívók és ütemezett események; HTTP & webhooks = HTTP és webhookok; Notes & debugging = Jegyzetek és hibakeresés; (support) ticket = hibajegy
- **nl** — Commands & clicks = Opdrachten en klikken; Events = Gebeurtenissen; Logic = Logica; Control = Besturing; Subflows & tasks = Subflows en taken; Variables = Variabelen; Discord info = Discord-info; Text = Tekst; Numbers = Getallen; Lists = Lijsten; Objects & JSON = Objecten en JSON; Dates & times = Datums en tijden; Messages = Berichten; Embeds = Embeds; Buttons, menus & forms = Knoppen, menu's en formulieren; Channels & threads = Kanalen en threads; Roles & server = Rollen en server; Moderation = Moderatie; Invites & scheduled events = Uitnodigingen en geplande evenementen; HTTP & webhooks = HTTP en webhooks; Notes & debugging = Notities en debuggen; (support) ticket = ticket
- **no** — Commands & clicks = Kommandoer og klikk; Events = Hendelser; Logic = Logikk; Control = Kontroll; Subflows & tasks = Delflyter og oppgaver; Variables = Variabler; Discord info = Discord-info; Text = Tekst; Numbers = Tall; Lists = Lister; Objects & JSON = Objekter og JSON; Dates & times = Datoer og klokkeslett; Messages = Meldinger; Embeds = Embeds; Buttons, menus & forms = Knapper, menyer og skjemaer; Channels & threads = Kanaler og tråder; Roles & server = Roller og server; Moderation = Moderering; Invites & scheduled events = Invitasjoner og planlagte arrangementer; HTTP & webhooks = HTTP og webhooks; Notes & debugging = Notater og feilsøking; (support) ticket = ticket
- **pl** — Commands & clicks = Polecenia i kliknięcia; Events = Zdarzenia; Logic = Logika; Control = Sterowanie; Subflows & tasks = Podprzepływy i zadania; Variables = Zmienne; Discord info = Informacje z Discorda; Text = Tekst; Numbers = Liczby; Lists = Listy; Objects & JSON = Obiekty i JSON; Dates & times = Daty i godziny; Messages = Wiadomości; Embeds = Embedy; Buttons, menus & forms = Przyciski, menu i formularze; Channels & threads = Kanały i wątki; Roles & server = Role i serwer; Moderation = Moderacja; Invites & scheduled events = Zaproszenia i zaplanowane wydarzenia; HTTP & webhooks = HTTP i webhooki; Notes & debugging = Notatki i debugowanie; (support) ticket = zgłoszenie
- **pt-BR** — Commands & clicks = Comandos e cliques; Events = Eventos; Logic = Lógica; Control = Controle; Subflows & tasks = Subfluxos e tarefas; Variables = Variáveis; Discord info = Informações do Discord; Text = Texto; Numbers = Números; Lists = Listas; Objects & JSON = Objetos e JSON; Dates & times = Datas e horários; Messages = Mensagens; Embeds = Embeds; Buttons, menus & forms = Botões, menus e formulários; Channels & threads = Canais e tópicos; Roles & server = Cargos e servidor; Moderation = Moderação; Invites & scheduled events = Convites e eventos agendados; HTTP & webhooks = HTTP e webhooks; Notes & debugging = Notas e depuração; (support) ticket = ticket
- **ro** — Commands & clicks = Comenzi și clicuri; Events = Evenimente; Logic = Logică; Control = Control; Subflows & tasks = Subfluxuri și sarcini; Variables = Variabile; Discord info = Informații Discord; Text = Text; Numbers = Numere; Lists = Liste; Objects & JSON = Obiecte și JSON; Dates & times = Date și ore; Messages = Mesaje; Embeds = Embeduri; Buttons, menus & forms = Butoane, meniuri și formulare; Channels & threads = Canale și fire; Roles & server = Roluri și server; Moderation = Moderare; Invites & scheduled events = Invitații și evenimente programate; HTTP & webhooks = HTTP și webhookuri; Notes & debugging = Note și depanare; (support) ticket = tichet
- **fi** — Commands & clicks = Komennot ja klikkaukset; Events = Tapahtumat; Logic = Logiikka; Control = Ohjaus; Subflows & tasks = Aliprosessit ja tehtävät; Variables = Muuttujat; Discord info = Discord-tiedot; Text = Teksti; Numbers = Luvut; Lists = Listat; Objects & JSON = Objektit ja JSON; Dates & times = Päivät ja ajat; Messages = Viestit; Embeds = Upotteet; Buttons, menus & forms = Painikkeet, valikot ja lomakkeet; Channels & threads = Kanavat ja ketjut; Roles & server = Roolit ja palvelin; Moderation = Moderointi; Invites & scheduled events = Kutsut ja ajastetut tapahtumat; HTTP & webhooks = HTTP ja webhookit; Notes & debugging = Muistiinpanot ja vianetsintä; (support) ticket = tukipyyntö
- **sv-SE** — Commands & clicks = Kommandon och klick; Events = Händelser; Logic = Logik; Control = Kontroll; Subflows & tasks = Delflöden och uppgifter; Variables = Variabler; Discord info = Discord-info; Text = Text; Numbers = Tal; Lists = Listor; Objects & JSON = Objekt och JSON; Dates & times = Datum och tider; Messages = Meddelanden; Embeds = Embeds; Buttons, menus & forms = Knappar, menyer och formulär; Channels & threads = Kanaler och trådar; Roles & server = Roller och server; Moderation = Moderering; Invites & scheduled events = Inbjudningar och schemalagda evenemang; HTTP & webhooks = HTTP och webhooks; Notes & debugging = Anteckningar och felsökning; (support) ticket = ärende
- **vi** — Commands & clicks = Lệnh & lượt nhấp; Events = Sự kiện; Logic = Logic; Control = Điều khiển; Subflows & tasks = Luồng con & tác vụ; Variables = Biến; Discord info = Thông tin Discord; Text = Văn bản; Numbers = Số; Lists = Danh sách; Objects & JSON = Đối tượng & JSON; Dates & times = Ngày & giờ; Messages = Tin nhắn; Embeds = Embed; Buttons, menus & forms = Nút, menu & biểu mẫu; Channels & threads = Kênh & chủ đề; Roles & server = Vai trò & máy chủ; Moderation = Kiểm duyệt; Invites & scheduled events = Lời mời & sự kiện đã lên lịch; HTTP & webhooks = HTTP & webhook; Notes & debugging = Ghi chú & gỡ lỗi; (support) ticket = ticket
- **tr** — Commands & clicks = Komutlar ve tıklamalar; Events = Olaylar; Logic = Mantık; Control = Kontrol; Subflows & tasks = Alt akışlar ve görevler; Variables = Değişkenler; Discord info = Discord bilgileri; Text = Metin; Numbers = Sayılar; Lists = Listeler; Objects & JSON = Nesneler ve JSON; Dates & times = Tarihler ve saatler; Messages = Mesajlar; Embeds = Embed'ler; Buttons, menus & forms = Düğmeler, menüler ve formlar; Channels & threads = Kanallar ve alt başlıklar; Roles & server = Roller ve sunucu; Moderation = Moderasyon; Invites & scheduled events = Davetler ve planlanmış etkinlikler; HTTP & webhooks = HTTP ve webhook'lar; Notes & debugging = Notlar ve hata ayıklama; (support) ticket = destek talebi
- **cs** — Commands & clicks = Příkazy a kliknutí; Events = Události; Logic = Logika; Control = Řízení; Subflows & tasks = Podtoky a úlohy; Variables = Proměnné; Discord info = Informace z Discordu; Text = Text; Numbers = Čísla; Lists = Seznamy; Objects & JSON = Objekty a JSON; Dates & times = Data a časy; Messages = Zprávy; Embeds = Embedy; Buttons, menus & forms = Tlačítka, nabídky a formuláře; Channels & threads = Kanály a vlákna; Roles & server = Role a server; Moderation = Moderace; Invites & scheduled events = Pozvánky a naplánované události; HTTP & webhooks = HTTP a webhooky; Notes & debugging = Poznámky a ladění; (support) ticket = tiket
- **el** — Commands & clicks = Εντολές και κλικ; Events = Συμβάντα; Logic = Λογική; Control = Έλεγχος; Subflows & tasks = Υπο-ροές και εργασίες; Variables = Μεταβλητές; Discord info = Πληροφορίες Discord; Text = Κείμενο; Numbers = Αριθμοί; Lists = Λίστες; Objects & JSON = Αντικείμενα και JSON; Dates & times = Ημερομηνίες και ώρες; Messages = Μηνύματα; Embeds = Embed; Buttons, menus & forms = Κουμπιά, μενού και φόρμες; Channels & threads = Κανάλια και νήματα; Roles & server = Ρόλοι και διακομιστής; Moderation = Εποπτεία; Invites & scheduled events = Προσκλήσεις και προγραμματισμένες εκδηλώσεις; HTTP & webhooks = HTTP και webhook; Notes & debugging = Σημειώσεις και αποσφαλμάτωση; (support) ticket = αίτημα υποστήριξης
- **bg** — Commands & clicks = Команди и кликвания; Events = Събития; Logic = Логика; Control = Управление; Subflows & tasks = Подпотоци и задачи; Variables = Променливи; Discord info = Информация от Discord; Text = Текст; Numbers = Числа; Lists = Списъци; Objects & JSON = Обекти и JSON; Dates & times = Дати и часове; Messages = Съобщения; Embeds = Embed-и; Buttons, menus & forms = Бутони, менюта и формуляри; Channels & threads = Канали и нишки; Roles & server = Роли и сървър; Moderation = Модериране; Invites & scheduled events = Покани и планирани събития; HTTP & webhooks = HTTP и webhook-ове; Notes & debugging = Бележки и отстраняване на грешки; (support) ticket = тикет
- **ru** — Commands & clicks = Команды и нажатия; Events = События; Logic = Логика; Control = Управление; Subflows & tasks = Подпотоки и задачи; Variables = Переменные; Discord info = Данные Discord; Text = Текст; Numbers = Числа; Lists = Списки; Objects & JSON = Объекты и JSON; Dates & times = Даты и время; Messages = Сообщения; Embeds = Эмбеды; Buttons, menus & forms = Кнопки, меню и формы; Channels & threads = Каналы и ветки; Roles & server = Роли и сервер; Moderation = Модерация; Invites & scheduled events = Приглашения и запланированные события; HTTP & webhooks = HTTP и вебхуки; Notes & debugging = Заметки и отладка; (support) ticket = тикет
- **uk** — Commands & clicks = Команди та натискання; Events = Події; Logic = Логіка; Control = Керування; Subflows & tasks = Підпотоки та завдання; Variables = Змінні; Discord info = Дані Discord; Text = Текст; Numbers = Числа; Lists = Списки; Objects & JSON = Об'єкти та JSON; Dates & times = Дати й час; Messages = Повідомлення; Embeds = Ембеди; Buttons, menus & forms = Кнопки, меню та форми; Channels & threads = Канали та гілки; Roles & server = Ролі та сервер; Moderation = Модерація; Invites & scheduled events = Запрошення та заплановані події; HTTP & webhooks = HTTP та вебхуки; Notes & debugging = Нотатки та налагодження; (support) ticket = тікет
- **hi** — Commands & clicks = कमांड और क्लिक; Events = इवेंट; Logic = लॉजिक; Control = कंट्रोल; Subflows & tasks = सबफ़्लो और टास्क; Variables = वेरिएबल; Discord info = Discord जानकारी; Text = टेक्स्ट; Numbers = संख्याएँ; Lists = सूचियाँ; Objects & JSON = ऑब्जेक्ट और JSON; Dates & times = तारीख़ और समय; Messages = मैसेज; Embeds = एम्बेड; Buttons, menus & forms = बटन, मेनू और फ़ॉर्म; Channels & threads = चैनल और थ्रेड; Roles & server = रोल और सर्वर; Moderation = मॉडरेशन; Invites & scheduled events = आमंत्रण और शेड्यूल किए गए इवेंट; HTTP & webhooks = HTTP और वेबहुक; Notes & debugging = नोट्स और डीबगिंग; (support) ticket = टिकट
- **th** — Commands & clicks = คำสั่งและการคลิก; Events = อีเวนต์; Logic = ตรรกะ; Control = การควบคุม; Subflows & tasks = โฟลว์ย่อยและงาน; Variables = ตัวแปร; Discord info = ข้อมูล Discord; Text = ข้อความตัวอักษร; Numbers = ตัวเลข; Lists = รายการ; Objects & JSON = ออบเจ็กต์และ JSON; Dates & times = วันที่และเวลา; Messages = ข้อความ; Embeds = เอ็มเบด; Buttons, menus & forms = ปุ่ม เมนู และฟอร์ม; Channels & threads = ช่องและเธรด; Roles & server = บทบาทและเซิร์ฟเวอร์; Moderation = การดูแล; Invites & scheduled events = คำเชิญและกิจกรรมที่ตั้งเวลาไว้; HTTP & webhooks = HTTP และเว็บฮุก; Notes & debugging = โน้ตและการดีบัก; (support) ticket = ทิกเก็ต
- **zh-CN** — Commands & clicks = 命令与点击; Events = 事件; Logic = 逻辑; Control = 控制; Subflows & tasks = 子流程与任务; Variables = 变量; Discord info = Discord 信息; Text = 文本; Numbers = 数字; Lists = 列表; Objects & JSON = 对象与 JSON; Dates & times = 日期与时间; Messages = 消息; Embeds = 嵌入; Buttons, menus & forms = 按钮、菜单与表单; Channels & threads = 频道与子区; Roles & server = 身份组与服务器; Moderation = 管理; Invites & scheduled events = 邀请与预定活动; HTTP & webhooks = HTTP 与 Webhook; Notes & debugging = 备注与调试; (support) ticket = 工单
- **ja** — Commands & clicks = コマンドとクリック; Events = イベント; Logic = ロジック; Control = 制御; Subflows & tasks = サブフローとタスク; Variables = 変数; Discord info = Discord の情報; Text = テキスト; Numbers = 数値; Lists = リスト; Objects & JSON = オブジェクトと JSON; Dates & times = 日付と時刻; Messages = メッセージ; Embeds = 埋め込み; Buttons, menus & forms = ボタン、メニュー、フォーム; Channels & threads = チャンネルとスレッド; Roles & server = ロールとサーバー; Moderation = モデレーション; Invites & scheduled events = 招待とスケジュールイベント; HTTP & webhooks = HTTP と Webhook; Notes & debugging = メモとデバッグ; (support) ticket = チケット
- **zh-TW** — Commands & clicks = 指令與點擊; Events = 事件; Logic = 邏輯; Control = 控制; Subflows & tasks = 子流程與任務; Variables = 變數; Discord info = Discord 資訊; Text = 文字; Numbers = 數字; Lists = 清單; Objects & JSON = 物件與 JSON; Dates & times = 日期與時間; Messages = 訊息; Embeds = 嵌入; Buttons, menus & forms = 按鈕、選單與表單; Channels & threads = 頻道與討論串; Roles & server = 身分組與伺服器; Moderation = 管理; Invites & scheduled events = 邀請與排定活動; HTTP & webhooks = HTTP 與 Webhook; Notes & debugging = 備註與偵錯; (support) ticket = 客服單
- **ko** — Commands & clicks = 명령어와 클릭; Events = 이벤트; Logic = 논리; Control = 제어; Subflows & tasks = 서브플로와 작업; Variables = 변수; Discord info = Discord 정보; Text = 텍스트; Numbers = 숫자; Lists = 목록; Objects & JSON = 객체와 JSON; Dates & times = 날짜와 시간; Messages = 메시지; Embeds = 임베드; Buttons, menus & forms = 버튼, 메뉴, 양식; Channels & threads = 채널과 스레드; Roles & server = 역할과 서버; Moderation = 관리; Invites & scheduled events = 초대와 예약 이벤트; HTTP & webhooks = HTTP와 웹훅; Notes & debugging = 메모와 디버깅; (support) ticket = 티켓
