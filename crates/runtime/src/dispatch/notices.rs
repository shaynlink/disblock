//! What Disblock itself answers on Discord, in the language of whoever used the command.

/// A notice Disblock answers with when the bot's program has nothing to say.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(super) enum Notice {
    Done,
    Failure,
    Held,
    RateLimit,
    ServerLimit,
    MissingCommand,
    MissingButton,
    MissingMenu,
    MissingForm,
    /// Buttons of Disblock's own that were used, or are too old.
    Expired,
    /// The command changed between the question and its answer.
    Changed,
    /// Buttons that wait for somebody else.
    NotYours,
}

const COUNT: usize = 12;

impl Notice {
    /// `locale` is the Discord client's, such as `en-US` or `fr`; English when Discord sent none
    /// or one Disblock does not speak.
    pub(super) fn text(self, locale: Option<&str>) -> &'static str {
        texts(locale)[self as usize]
    }
}

fn texts(locale: Option<&str>) -> &'static [&'static str; COUNT] {
    let Some(locale) = locale else {
        return &NOTICES[0].1;
    };
    let language = locale.split('-').next().unwrap_or(locale);
    NOTICES
        .iter()
        .find(|(code, _)| *code == locale)
        .or_else(|| NOTICES.iter().find(|(code, _)| *code == language))
        .map_or(&NOTICES[0].1, |(_, texts)| texts)
}

/// Each language's notices, in the order of [`Notice`]; Discord's `en-US` and `en-GB` read `en`.
static NOTICES: [(&str, [&str; COUNT]); 31] = [
    (
        "en",
        [
            "✅ Done.",
            "Something went wrong while running this command.",
            "This bot is paused on Disblock for now. Its owner can see why in the dashboard.",
            "This bot is receiving too many requests right now. Try again in a minute.",
            "This bot is in more servers than its plan allows. Its owner can upgrade it on Disblock.",
            "This command is not available anymore.",
            "This button is not available anymore.",
            "This menu is not available anymore.",
            "This form is not available anymore.",
            "These buttons were already used, or are older than 15 minutes. Run the command again.",
            "This command changed since you ran it, so nothing was done. Run it again.",
            "Only the person who ran the command can use these buttons.",
        ],
    ),
    (
        "fr",
        [
            "✅ C'est fait.",
            "Une erreur est survenue pendant l'exécution de cette commande.",
            "Ce bot est en pause sur Disblock pour le moment. Son propriétaire peut voir pourquoi dans le tableau de bord.",
            "Ce bot reçoit trop de demandes en ce moment. Réessayez dans une minute.",
            "Ce bot est dans plus de serveurs que son offre ne le permet. Son propriétaire peut changer d'offre sur Disblock.",
            "Cette commande n'est plus disponible.",
            "Ce bouton n'est plus disponible.",
            "Ce menu n'est plus disponible.",
            "Ce formulaire n'est plus disponible.",
            "Ces boutons ont déjà servi, ou datent de plus de 15 minutes. Relancez la commande.",
            "Cette commande a changé depuis que vous l'avez lancée : rien n'a été fait. Relancez-la.",
            "Seule la personne qui a lancé la commande peut utiliser ces boutons.",
        ],
    ),
    (
        "id",
        [
            "✅ Selesai.",
            "Terjadi kesalahan saat menjalankan perintah ini.",
            "Bot ini sedang dijeda di Disblock. Pemiliknya dapat melihat alasannya di dasbor.",
            "Bot ini sedang menerima terlalu banyak permintaan. Coba lagi dalam satu menit.",
            "Bot ini berada di lebih banyak server daripada yang diizinkan paketnya. Pemiliknya dapat meningkatkan paketnya di Disblock.",
            "Perintah ini sudah tidak tersedia.",
            "Tombol ini sudah tidak tersedia.",
            "Menu ini sudah tidak tersedia.",
            "Formulir ini sudah tidak tersedia.",
            "Tombol ini sudah digunakan, atau sudah lebih dari 15 menit. Jalankan perintahnya lagi.",
            "Perintah ini berubah sejak kamu menjalankannya, jadi tidak ada yang dilakukan. Jalankan lagi.",
            "Hanya orang yang menjalankan perintah ini yang dapat menggunakan tombolnya.",
        ],
    ),
    (
        "da",
        [
            "✅ Færdig.",
            "Der opstod en fejl under udførelsen af denne kommando.",
            "Denne bot er sat på pause på Disblock lige nu. Ejeren kan se hvorfor i kontrolpanelet.",
            "Denne bot modtager for mange forespørgsler lige nu. Prøv igen om et minut.",
            "Denne bot er på flere servere, end dens abonnement tillader. Ejeren kan opgradere den på Disblock.",
            "Denne kommando er ikke længere tilgængelig.",
            "Denne knap er ikke længere tilgængelig.",
            "Denne menu er ikke længere tilgængelig.",
            "Denne formular er ikke længere tilgængelig.",
            "Disse knapper er allerede brugt eller er mere end 15 minutter gamle. Kør kommandoen igen.",
            "Denne kommando er ændret, siden du kørte den, så der blev ikke gjort noget. Kør den igen.",
            "Kun den person, der kørte kommandoen, kan bruge disse knapper.",
        ],
    ),
    (
        "de",
        [
            "✅ Erledigt.",
            "Beim Ausführen dieses Befehls ist ein Fehler aufgetreten.",
            "Dieser Bot ist auf Disblock vorerst pausiert. Sein Besitzer sieht im Dashboard, warum.",
            "Dieser Bot erhält gerade zu viele Anfragen. Versuche es in einer Minute erneut.",
            "Dieser Bot ist auf mehr Servern, als sein Tarif erlaubt. Sein Besitzer kann ihn auf Disblock upgraden.",
            "Dieser Befehl ist nicht mehr verfügbar.",
            "Diese Schaltfläche ist nicht mehr verfügbar.",
            "Dieses Menü ist nicht mehr verfügbar.",
            "Dieses Formular ist nicht mehr verfügbar.",
            "Diese Schaltflächen wurden bereits benutzt oder sind älter als 15 Minuten. Führe den Befehl erneut aus.",
            "Dieser Befehl wurde geändert, seit du ihn ausgeführt hast, deshalb ist nichts passiert. Führe ihn erneut aus.",
            "Nur die Person, die den Befehl ausgeführt hat, kann diese Schaltflächen benutzen.",
        ],
    ),
    (
        "es-ES",
        [
            "✅ Hecho.",
            "Algo ha salido mal al ejecutar este comando.",
            "Este bot está en pausa en Disblock por ahora. Su propietario puede ver el motivo en el panel.",
            "Este bot está recibiendo demasiadas solicitudes ahora mismo. Inténtalo de nuevo dentro de un minuto.",
            "Este bot está en más servidores de los que permite su plan. Su propietario puede mejorarlo en Disblock.",
            "Este comando ya no está disponible.",
            "Este botón ya no está disponible.",
            "Este menú ya no está disponible.",
            "Este formulario ya no está disponible.",
            "Estos botones ya se han usado o tienen más de 15 minutos. Vuelve a ejecutar el comando.",
            "Este comando ha cambiado desde que lo ejecutaste, así que no se ha hecho nada. Vuelve a ejecutarlo.",
            "Solo la persona que ejecutó el comando puede usar estos botones.",
        ],
    ),
    (
        "es-419",
        [
            "✅ Listo.",
            "Algo salió mal al ejecutar este comando.",
            "Este bot está en pausa en Disblock por ahora. Su dueño puede ver el motivo en el panel.",
            "Este bot está recibiendo demasiadas solicitudes en este momento. Vuelve a intentarlo en un minuto.",
            "Este bot está en más servidores de los que permite su plan. Su dueño puede mejorarlo en Disblock.",
            "Este comando ya no está disponible.",
            "Este botón ya no está disponible.",
            "Este menú ya no está disponible.",
            "Este formulario ya no está disponible.",
            "Estos botones ya se usaron o tienen más de 15 minutos. Vuelve a ejecutar el comando.",
            "Este comando cambió desde que lo ejecutaste, así que no se hizo nada. Vuelve a ejecutarlo.",
            "Solo la persona que ejecutó el comando puede usar estos botones.",
        ],
    ),
    (
        "hr",
        [
            "✅ Gotovo.",
            "Došlo je do pogreške pri izvršavanju ove naredbe.",
            "Ovaj je bot zasad pauziran na Disblocku. Vlasnik na nadzornoj ploči može vidjeti zašto.",
            "Ovaj bot trenutačno prima previše zahtjeva. Pokušajte ponovno za minutu.",
            "Ovaj je bot na više servera nego što mu plan dopušta. Vlasnik ga može nadograditi na Disblocku.",
            "Ova naredba više nije dostupna.",
            "Ovaj gumb više nije dostupan.",
            "Ovaj izbornik više nije dostupan.",
            "Ovaj obrazac više nije dostupan.",
            "Ovi su gumbi već iskorišteni ili su stariji od 15 minuta. Ponovno pokrenite naredbu.",
            "Ova se naredba promijenila otkako ste je pokrenuli, pa ništa nije učinjeno. Pokrenite je ponovno.",
            "Samo osoba koja je pokrenula naredbu može koristiti ove gumbe.",
        ],
    ),
    (
        "it",
        [
            "✅ Fatto.",
            "Si è verificato un errore durante l'esecuzione di questo comando.",
            "Questo bot è al momento in pausa su Disblock. Il proprietario può vederne il motivo nella dashboard.",
            "Questo bot sta ricevendo troppe richieste in questo momento. Riprova tra un minuto.",
            "Questo bot è in più server di quanti ne consenta il suo piano. Il proprietario può passare a un piano superiore su Disblock.",
            "Questo comando non è più disponibile.",
            "Questo pulsante non è più disponibile.",
            "Questo menu non è più disponibile.",
            "Questo modulo non è più disponibile.",
            "Questi pulsanti sono già stati usati o hanno più di 15 minuti. Esegui di nuovo il comando.",
            "Questo comando è cambiato da quando l'hai eseguito, quindi non è stato fatto nulla. Eseguilo di nuovo.",
            "Solo la persona che ha eseguito il comando può usare questi pulsanti.",
        ],
    ),
    (
        "lt",
        [
            "✅ Atlikta.",
            "Vykdant šią komandą įvyko klaida.",
            "Šis botas „Disblock“ platformoje kol kas pristabdytas. Jo savininkas valdymo skydelyje gali pamatyti, kodėl.",
            "Šis botas šiuo metu gauna per daug užklausų. Bandykite dar kartą po minutės.",
            "Šis botas pridėtas į daugiau serverių, nei leidžia jo planas. Savininkas gali pasirinkti didesnį planą „Disblock“ platformoje.",
            "Ši komanda nebepasiekiama.",
            "Šis mygtukas nebepasiekiamas.",
            "Šis meniu nebepasiekiamas.",
            "Ši forma nebepasiekiama.",
            "Šie mygtukai jau panaudoti arba yra senesni nei 15 minučių. Paleiskite komandą dar kartą.",
            "Ši komanda pasikeitė nuo tada, kai ją paleidote, todėl nieko nebuvo atlikta. Paleiskite ją dar kartą.",
            "Šiuos mygtukus gali naudoti tik komandą paleidęs asmuo.",
        ],
    ),
    (
        "hu",
        [
            "✅ Kész.",
            "Hiba történt a parancs futtatása közben.",
            "Ez a bot jelenleg szüneteltetve van a Disblockon. A tulajdonosa az irányítópulton láthatja, miért.",
            "Ez a bot most túl sok kérést kap. Próbáld újra egy perc múlva.",
            "Ez a bot több szerveren van, mint amennyit a csomagja megenged. A tulajdonosa a Disblockon válthat nagyobb csomagra.",
            "Ez a parancs már nem érhető el.",
            "Ez a gomb már nem érhető el.",
            "Ez a menü már nem érhető el.",
            "Ez az űrlap már nem érhető el.",
            "Ezeket a gombokat már használták, vagy 15 percnél régebbiek. Futtasd újra a parancsot.",
            "Ez a parancs megváltozott, mióta futtattad, ezért nem történt semmi. Futtasd újra.",
            "Ezeket a gombokat csak az használhatja, aki a parancsot futtatta.",
        ],
    ),
    (
        "nl",
        [
            "✅ Klaar.",
            "Er ging iets mis bij het uitvoeren van deze opdracht.",
            "Deze bot is voorlopig gepauzeerd op Disblock. De eigenaar kan in het dashboard zien waarom.",
            "Deze bot ontvangt nu te veel verzoeken. Probeer het over een minuut opnieuw.",
            "Deze bot zit in meer servers dan zijn abonnement toestaat. De eigenaar kan upgraden op Disblock.",
            "Deze opdracht is niet meer beschikbaar.",
            "Deze knop is niet meer beschikbaar.",
            "Dit menu is niet meer beschikbaar.",
            "Dit formulier is niet meer beschikbaar.",
            "Deze knoppen zijn al gebruikt of zijn ouder dan 15 minuten. Voer de opdracht opnieuw uit.",
            "Deze opdracht is gewijzigd sinds je hem uitvoerde, dus er is niets gedaan. Voer hem opnieuw uit.",
            "Alleen de persoon die de opdracht heeft uitgevoerd, kan deze knoppen gebruiken.",
        ],
    ),
    (
        "no",
        [
            "✅ Ferdig.",
            "Noe gikk galt under kjøringen av denne kommandoen.",
            "Denne boten er satt på pause på Disblock inntil videre. Eieren kan se hvorfor i kontrollpanelet.",
            "Denne boten mottar for mange forespørsler akkurat nå. Prøv igjen om et minutt.",
            "Denne boten er på flere servere enn abonnementet tillater. Eieren kan oppgradere den på Disblock.",
            "Denne kommandoen er ikke lenger tilgjengelig.",
            "Denne knappen er ikke lenger tilgjengelig.",
            "Denne menyen er ikke lenger tilgjengelig.",
            "Dette skjemaet er ikke lenger tilgjengelig.",
            "Disse knappene er allerede brukt eller er mer enn 15 minutter gamle. Kjør kommandoen på nytt.",
            "Denne kommandoen er endret siden du kjørte den, så ingenting ble gjort. Kjør den på nytt.",
            "Bare personen som kjørte kommandoen, kan bruke disse knappene.",
        ],
    ),
    (
        "pl",
        [
            "✅ Gotowe.",
            "Podczas wykonywania tego polecenia wystąpił błąd.",
            "Ten bot jest obecnie wstrzymany w Disblock. Jego właściciel może sprawdzić powód w panelu.",
            "Ten bot otrzymuje teraz zbyt wiele żądań. Spróbuj ponownie za minutę.",
            "Ten bot jest na większej liczbie serwerów, niż pozwala jego plan. Właściciel może zmienić plan na wyższy w Disblock.",
            "To polecenie nie jest już dostępne.",
            "Ten przycisk nie jest już dostępny.",
            "To menu nie jest już dostępne.",
            "Ten formularz nie jest już dostępny.",
            "Te przyciski zostały już użyte albo mają ponad 15 minut. Uruchom polecenie ponownie.",
            "To polecenie zmieniło się od czasu jego uruchomienia, więc nic nie zostało zrobione. Uruchom je ponownie.",
            "Tych przycisków może używać tylko osoba, która uruchomiła polecenie.",
        ],
    ),
    (
        "pt-BR",
        [
            "✅ Pronto.",
            "Algo deu errado ao executar este comando.",
            "Este bot está pausado no Disblock por enquanto. O dono pode ver o motivo no painel.",
            "Este bot está recebendo solicitações demais agora. Tente novamente em um minuto.",
            "Este bot está em mais servidores do que o plano permite. O dono pode fazer upgrade no Disblock.",
            "Este comando não está mais disponível.",
            "Este botão não está mais disponível.",
            "Este menu não está mais disponível.",
            "Este formulário não está mais disponível.",
            "Estes botões já foram usados ou têm mais de 15 minutos. Execute o comando novamente.",
            "Este comando mudou desde que você o executou, então nada foi feito. Execute-o novamente.",
            "Só a pessoa que executou o comando pode usar estes botões.",
        ],
    ),
    (
        "ro",
        [
            "✅ Gata.",
            "A apărut o eroare la executarea acestei comenzi.",
            "Acest bot este întrerupt deocamdată pe Disblock. Proprietarul poate vedea motivul în panoul de control.",
            "Acest bot primește prea multe cereri acum. Încearcă din nou peste un minut.",
            "Acest bot este pe mai multe servere decât permite planul său. Proprietarul îl poate trece la un plan superior pe Disblock.",
            "Această comandă nu mai este disponibilă.",
            "Acest buton nu mai este disponibil.",
            "Acest meniu nu mai este disponibil.",
            "Acest formular nu mai este disponibil.",
            "Aceste butoane au fost deja folosite sau sunt mai vechi de 15 minute. Rulează comanda din nou.",
            "Această comandă s-a schimbat de când ai rulat-o, așa că nu s-a făcut nimic. Ruleaz-o din nou.",
            "Doar persoana care a rulat comanda poate folosi aceste butoane.",
        ],
    ),
    (
        "fi",
        [
            "✅ Valmis.",
            "Tämän komennon suorittamisessa tapahtui virhe.",
            "Tämä botti on toistaiseksi keskeytetty Disblockissa. Sen omistaja näkee syyn hallintapaneelista.",
            "Tämä botti saa juuri nyt liian monta pyyntöä. Yritä uudelleen minuutin kuluttua.",
            "Tämä botti on useammalla palvelimella kuin sen paketti sallii. Omistaja voi vaihtaa isompaan pakettiin Disblockissa.",
            "Tämä komento ei ole enää käytettävissä.",
            "Tämä painike ei ole enää käytettävissä.",
            "Tämä valikko ei ole enää käytettävissä.",
            "Tämä lomake ei ole enää käytettävissä.",
            "Näitä painikkeita on jo käytetty tai ne ovat yli 15 minuuttia vanhoja. Suorita komento uudelleen.",
            "Tämä komento on muuttunut sen jälkeen, kun suoritit sen, joten mitään ei tehty. Suorita se uudelleen.",
            "Vain komennon suorittanut henkilö voi käyttää näitä painikkeita.",
        ],
    ),
    (
        "sv-SE",
        [
            "✅ Klart.",
            "Något gick fel när det här kommandot kördes.",
            "Den här boten är pausad på Disblock för tillfället. Ägaren kan se varför i kontrollpanelen.",
            "Den här boten tar emot för många förfrågningar just nu. Försök igen om en minut.",
            "Den här boten finns på fler servrar än dess abonnemang tillåter. Ägaren kan uppgradera den på Disblock.",
            "Det här kommandot är inte längre tillgängligt.",
            "Den här knappen är inte längre tillgänglig.",
            "Den här menyn är inte längre tillgänglig.",
            "Det här formuläret är inte längre tillgängligt.",
            "De här knapparna har redan använts eller är äldre än 15 minuter. Kör kommandot igen.",
            "Det här kommandot har ändrats sedan du körde det, så ingenting gjordes. Kör det igen.",
            "Bara personen som körde kommandot kan använda de här knapparna.",
        ],
    ),
    (
        "vi",
        [
            "✅ Xong.",
            "Đã xảy ra lỗi khi chạy lệnh này.",
            "Bot này hiện đang bị tạm dừng trên Disblock. Chủ sở hữu có thể xem lý do trong bảng điều khiển.",
            "Bot này đang nhận quá nhiều yêu cầu. Hãy thử lại sau một phút.",
            "Bot này đang ở nhiều máy chủ hơn mức gói của nó cho phép. Chủ sở hữu có thể nâng cấp gói trên Disblock.",
            "Lệnh này không còn khả dụng.",
            "Nút này không còn khả dụng.",
            "Menu này không còn khả dụng.",
            "Biểu mẫu này không còn khả dụng.",
            "Các nút này đã được dùng hoặc đã quá 15 phút. Hãy chạy lại lệnh.",
            "Lệnh này đã thay đổi kể từ khi bạn chạy, nên chưa có gì được thực hiện. Hãy chạy lại.",
            "Chỉ người đã chạy lệnh mới có thể dùng các nút này.",
        ],
    ),
    (
        "tr",
        [
            "✅ Tamam.",
            "Bu komut çalıştırılırken bir hata oluştu.",
            "Bu bot şimdilik Disblock'ta duraklatıldı. Sahibi nedenini panelde görebilir.",
            "Bu bot şu anda çok fazla istek alıyor. Bir dakika sonra tekrar dene.",
            "Bu bot, planının izin verdiğinden daha fazla sunucuda. Sahibi Disblock'ta planını yükseltebilir.",
            "Bu komut artık kullanılamıyor.",
            "Bu düğme artık kullanılamıyor.",
            "Bu menü artık kullanılamıyor.",
            "Bu form artık kullanılamıyor.",
            "Bu düğmeler zaten kullanıldı veya 15 dakikadan eski. Komutu yeniden çalıştır.",
            "Bu komut sen çalıştırdıktan sonra değişti, bu yüzden hiçbir şey yapılmadı. Yeniden çalıştır.",
            "Bu düğmeleri yalnızca komutu çalıştıran kişi kullanabilir.",
        ],
    ),
    (
        "cs",
        [
            "✅ Hotovo.",
            "Při spuštění tohoto příkazu došlo k chybě.",
            "Tento bot je na Disblocku zatím pozastaven. Jeho majitel v ovládacím panelu uvidí proč.",
            "Tento bot teď dostává příliš mnoho požadavků. Zkuste to znovu za minutu.",
            "Tento bot je na více serverech, než povoluje jeho tarif. Majitel ho může na Disblocku převést na vyšší tarif.",
            "Tento příkaz už není k dispozici.",
            "Toto tlačítko už není k dispozici.",
            "Tato nabídka už není k dispozici.",
            "Tento formulář už není k dispozici.",
            "Tato tlačítka už byla použita nebo jsou starší než 15 minut. Spusťte příkaz znovu.",
            "Tento příkaz se od spuštění změnil, takže se nic neprovedlo. Spusťte ho znovu.",
            "Tato tlačítka může použít jen osoba, která příkaz spustila.",
        ],
    ),
    (
        "el",
        [
            "✅ Έγινε.",
            "Παρουσιάστηκε σφάλμα κατά την εκτέλεση αυτής της εντολής.",
            "Αυτό το bot έχει τεθεί σε παύση στο Disblock προς το παρόν. Ο κάτοχός του μπορεί να δει τον λόγο στον πίνακα ελέγχου.",
            "Αυτό το bot δέχεται πάρα πολλά αιτήματα αυτή τη στιγμή. Δοκιμάστε ξανά σε ένα λεπτό.",
            "Αυτό το bot βρίσκεται σε περισσότερους διακομιστές από όσους επιτρέπει το πρόγραμμά του. Ο κάτοχός του μπορεί να το αναβαθμίσει στο Disblock.",
            "Αυτή η εντολή δεν είναι πλέον διαθέσιμη.",
            "Αυτό το κουμπί δεν είναι πλέον διαθέσιμο.",
            "Αυτό το μενού δεν είναι πλέον διαθέσιμο.",
            "Αυτή η φόρμα δεν είναι πλέον διαθέσιμη.",
            "Αυτά τα κουμπιά έχουν ήδη χρησιμοποιηθεί ή είναι παλαιότερα από 15 λεπτά. Εκτελέστε ξανά την εντολή.",
            "Αυτή η εντολή άλλαξε αφότου την εκτελέσατε, οπότε δεν έγινε τίποτα. Εκτελέστε την ξανά.",
            "Μόνο το άτομο που εκτέλεσε την εντολή μπορεί να χρησιμοποιήσει αυτά τα κουμπιά.",
        ],
    ),
    (
        "bg",
        [
            "✅ Готово.",
            "Възникна грешка при изпълнението на тази команда.",
            "Този бот засега е на пауза в Disblock. Собственикът му може да види причината в таблото за управление.",
            "Този бот получава твърде много заявки в момента. Опитайте отново след минута.",
            "Този бот е в повече сървъри, отколкото позволява планът му. Собственикът може да го надгради в Disblock.",
            "Тази команда вече не е налична.",
            "Този бутон вече не е наличен.",
            "Това меню вече не е налично.",
            "Този формуляр вече не е наличен.",
            "Тези бутони вече са използвани или са отпреди повече от 15 минути. Изпълнете командата отново.",
            "Тази команда се е променила, откакто я изпълнихте, затова нищо не беше направено. Изпълнете я отново.",
            "Само човекът, изпълнил командата, може да използва тези бутони.",
        ],
    ),
    (
        "ru",
        [
            "✅ Готово.",
            "При выполнении этой команды произошла ошибка.",
            "Этот бот пока приостановлен в Disblock. Его владелец может увидеть причину в панели управления.",
            "Этот бот сейчас получает слишком много запросов. Попробуйте ещё раз через минуту.",
            "Этот бот добавлен на большее число серверов, чем позволяет его тариф. Владелец может повысить тариф в Disblock.",
            "Эта команда больше недоступна.",
            "Эта кнопка больше недоступна.",
            "Это меню больше недоступно.",
            "Эта форма больше недоступна.",
            "Эти кнопки уже использованы или появились больше 15 минут назад. Запустите команду ещё раз.",
            "Эта команда изменилась после того, как вы её запустили, поэтому ничего не сделано. Запустите её ещё раз.",
            "Эти кнопки может использовать только тот, кто запустил команду.",
        ],
    ),
    (
        "uk",
        [
            "✅ Готово.",
            "Під час виконання цієї команди сталася помилка.",
            "Цього бота поки призупинено в Disblock. Його власник може побачити причину на панелі керування.",
            "Цей бот зараз отримує забагато запитів. Спробуйте ще раз за хвилину.",
            "Цей бот додано на більше серверів, ніж дозволяє його тариф. Власник може підвищити тариф у Disblock.",
            "Ця команда більше недоступна.",
            "Ця кнопка більше недоступна.",
            "Це меню більше недоступне.",
            "Ця форма більше недоступна.",
            "Ці кнопки вже використано або вони з'явилися понад 15 хвилин тому. Запустіть команду ще раз.",
            "Ця команда змінилася після того, як ви її запустили, тому нічого не зроблено. Запустіть її ще раз.",
            "Ці кнопки може використовувати лише той, хто запустив команду.",
        ],
    ),
    (
        "hi",
        [
            "✅ हो गया।",
            "यह कमांड चलाते समय कुछ गड़बड़ हो गई।",
            "यह बॉट फ़िलहाल Disblock पर रोका गया है। इसका मालिक डैशबोर्ड में कारण देख सकता है।",
            "इस बॉट को अभी बहुत ज़्यादा अनुरोध मिल रहे हैं। एक मिनट बाद फिर से कोशिश करें।",
            "यह बॉट अपने प्लान की सीमा से ज़्यादा सर्वरों में है। इसका मालिक Disblock पर प्लान अपग्रेड कर सकता है।",
            "यह कमांड अब उपलब्ध नहीं है।",
            "यह बटन अब उपलब्ध नहीं है।",
            "यह मेनू अब उपलब्ध नहीं है।",
            "यह फ़ॉर्म अब उपलब्ध नहीं है।",
            "ये बटन पहले ही इस्तेमाल हो चुके हैं, या 15 मिनट से ज़्यादा पुराने हैं। कमांड फिर से चलाएँ।",
            "आपके चलाने के बाद यह कमांड बदल गई है, इसलिए कुछ नहीं किया गया। इसे फिर से चलाएँ।",
            "केवल कमांड चलाने वाला व्यक्ति ही इन बटनों का इस्तेमाल कर सकता है।",
        ],
    ),
    (
        "th",
        [
            "✅ เรียบร้อย",
            "เกิดข้อผิดพลาดขณะเรียกใช้คำสั่งนี้",
            "บอทนี้ถูกหยุดชั่วคราวบน Disblock เจ้าของบอทดูสาเหตุได้ในแดชบอร์ด",
            "บอทนี้ได้รับคำขอมากเกินไปในขณะนี้ โปรดลองอีกครั้งในอีกหนึ่งนาที",
            "บอทนี้อยู่ในเซิร์ฟเวอร์มากกว่าที่แพ็กเกจอนุญาต เจ้าของบอทอัปเกรดได้บน Disblock",
            "คำสั่งนี้ใช้งานไม่ได้แล้ว",
            "ปุ่มนี้ใช้งานไม่ได้แล้ว",
            "เมนูนี้ใช้งานไม่ได้แล้ว",
            "แบบฟอร์มนี้ใช้งานไม่ได้แล้ว",
            "ปุ่มเหล่านี้ถูกใช้ไปแล้ว หรือเก่ากว่า 15 นาที โปรดเรียกใช้คำสั่งอีกครั้ง",
            "คำสั่งนี้เปลี่ยนไปหลังจากที่คุณเรียกใช้ จึงยังไม่ได้ทำอะไร โปรดเรียกใช้อีกครั้ง",
            "เฉพาะผู้ที่เรียกใช้คำสั่งเท่านั้นที่ใช้ปุ่มเหล่านี้ได้",
        ],
    ),
    (
        "zh-CN",
        [
            "✅ 已完成。",
            "运行此命令时出错了。",
            "此机器人目前已在 Disblock 上暂停。其所有者可以在控制面板中查看原因。",
            "此机器人目前收到的请求过多。请一分钟后再试。",
            "此机器人所在的服务器数量超出了其套餐上限。其所有者可以在 Disblock 上升级套餐。",
            "此命令已不再可用。",
            "此按钮已不再可用。",
            "此菜单已不再可用。",
            "此表单已不再可用。",
            "这些按钮已被使用，或已超过 15 分钟。请重新运行命令。",
            "您运行此命令后，它已发生更改，因此未执行任何操作。请重新运行。",
            "只有运行该命令的人才能使用这些按钮。",
        ],
    ),
    (
        "ja",
        [
            "✅ 完了しました。",
            "このコマンドの実行中にエラーが発生しました。",
            "このボットは現在 Disblock で一時停止中です。所有者はダッシュボードで理由を確認できます。",
            "このボットへのリクエストが現在多すぎます。1 分後にもう一度お試しください。",
            "このボットはプランの上限を超える数のサーバーに参加しています。所有者は Disblock でプランをアップグレードできます。",
            "このコマンドはもう利用できません。",
            "このボタンはもう利用できません。",
            "このメニューはもう利用できません。",
            "このフォームはもう利用できません。",
            "これらのボタンはすでに使用されたか、15 分以上経過しています。もう一度コマンドを実行してください。",
            "実行後にこのコマンドが変更されたため、何も行われませんでした。もう一度実行してください。",
            "これらのボタンを使えるのは、コマンドを実行した人だけです。",
        ],
    ),
    (
        "zh-TW",
        [
            "✅ 完成。",
            "執行此指令時發生錯誤。",
            "此機器人目前已在 Disblock 上暫停。擁有者可以在控制台查看原因。",
            "此機器人目前收到過多請求。請在一分鐘後再試一次。",
            "此機器人所在的伺服器數量超過其方案上限。擁有者可以在 Disblock 上升級方案。",
            "此指令已無法使用。",
            "此按鈕已無法使用。",
            "此選單已無法使用。",
            "此表單已無法使用。",
            "這些按鈕已被使用，或已超過 15 分鐘。請重新執行指令。",
            "您執行此指令後，它已有變更，因此未執行任何動作。請重新執行。",
            "只有執行該指令的人才能使用這些按鈕。",
        ],
    ),
    (
        "ko",
        [
            "✅ 완료되었습니다.",
            "이 명령어를 실행하는 중 문제가 발생했습니다.",
            "이 봇은 현재 Disblock에서 일시 중지되었습니다. 소유자는 대시보드에서 이유를 확인할 수 있습니다.",
            "이 봇에 현재 요청이 너무 많습니다. 1분 후에 다시 시도해 주세요.",
            "이 봇은 요금제에서 허용하는 것보다 많은 서버에 있습니다. 소유자는 Disblock에서 요금제를 업그레이드할 수 있습니다.",
            "이 명령어는 더 이상 사용할 수 없습니다.",
            "이 버튼은 더 이상 사용할 수 없습니다.",
            "이 메뉴는 더 이상 사용할 수 없습니다.",
            "이 양식은 더 이상 사용할 수 없습니다.",
            "이 버튼은 이미 사용되었거나 15분이 지났습니다. 명령어를 다시 실행해 주세요.",
            "실행한 뒤에 이 명령어가 변경되어 아무 작업도 하지 않았습니다. 다시 실행해 주세요.",
            "명령어를 실행한 사람만 이 버튼을 사용할 수 있습니다.",
        ],
    ),
];

#[cfg(test)]
mod tests {
    use super::*;

    /// Every locale Discord sends with an interaction.
    const DISCORD_LOCALES: [&str; 32] = [
        "id", "da", "de", "en-GB", "en-US", "es-ES", "es-419", "fr", "hr", "it", "lt", "hu", "nl",
        "no", "pl", "pt-BR", "ro", "fi", "sv-SE", "vi", "tr", "cs", "el", "bg", "ru", "uk", "hi",
        "th", "zh-CN", "ja", "zh-TW", "ko",
    ];

    #[test]
    fn a_notice_is_written_in_the_language_of_the_discord_client() {
        assert_eq!(
            Notice::MissingButton.text(Some("fr")),
            "Ce bouton n'est plus disponible."
        );
        assert_eq!(
            Notice::MissingButton.text(Some("de")),
            "Diese Schaltfläche ist nicht mehr verfügbar."
        );
        assert_eq!(Notice::Done.text(Some("es-419")), "✅ Listo.");
        for locale in [Some("en-US"), Some("en-GB"), Some("xx"), None] {
            assert_eq!(
                Notice::MissingButton.text(locale),
                "This button is not available anymore."
            );
        }
    }

    #[test]
    fn every_discord_locale_has_its_own_notices() {
        for locale in DISCORD_LOCALES {
            let texts = texts(Some(locale));
            let english = locale.starts_with("en-");
            assert_eq!(std::ptr::eq(texts, &NOTICES[0].1), english, "{locale}");
            assert!(texts.iter().all(|text| !text.trim().is_empty()), "{locale}");
        }
        let mut codes: Vec<_> = NOTICES.iter().map(|(code, _)| *code).collect();
        codes.sort_unstable();
        codes.dedup();
        assert_eq!(codes.len(), NOTICES.len());
    }
}
