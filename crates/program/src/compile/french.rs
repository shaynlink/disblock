//! The French of this module's errors.

use super::*;
use crate::french::{French, invalid_emoji, word};

impl French for CompileFailure {
    fn french(&self) -> String {
        self.error.french()
    }
}

impl French for CompileError {
    fn french(&self) -> String {
        match self {
            Self::TooManyHandlers => {
                format!("un bot peut avoir au plus {MAX_HANDLERS} déclencheurs")
            }
            Self::TooManyCommands => {
                format!("un bot peut avoir au plus {MAX_COMMANDS} commandes slash")
            }
            Self::TooManyContextCommands(kind) => format!(
                "un bot peut avoir au plus {MAX_CONTEXT_COMMANDS} commandes de menu {}",
                word(kind)
            ),
            Self::TooManySchedules => {
                format!("un bot peut avoir au plus {MAX_SCHEDULES} déclencheurs programmés")
            }
            Self::TooManyWebhooks => {
                format!("un bot peut avoir au plus {MAX_WEBHOOKS} webhooks entrants")
            }
            Self::TooManySubflows => {
                format!("un bot peut avoir au plus {MAX_SUBFLOWS} sous-flux")
            }
            Self::TooManyCanvases => format!("un bot peut avoir au plus {MAX_CANVASES} images"),
            Self::DuplicateCanvas(id) => format!("deux images ont le même ID `{id}`"),
            Self::Canvas { name, reason } => format!("image « {name} » : {}", reason.french()),
            Self::Handler { handler, reason } => {
                format!("déclencheur n° {} : {}", handler + 1, reason.french())
            }
            Self::Subflow { subflow, reason } => {
                format!("sous-flux n° {} : {}", subflow + 1, reason.french())
            }
        }
    }
}

impl French for HandlerError {
    fn french(&self) -> String {
        match self {
            Self::InvalidName(name) => format!(
                "`{name}` n'est pas un nom valide : utilisez 1 à 32 lettres minuscules, chiffres, `-` ou `_`"
            ),
            Self::InvalidContextName => {
                "le nom d'une commande de menu doit faire 1 à 32 caractères".to_owned()
            }
            Self::UnknownAutocompleteCommand(name) => {
                format!("aucune commande slash de ce bot ne s'appelle `/{name}`")
            }
            Self::UnknownAutocompleteOption { command, option } => {
                format!("`/{command}` n'a pas d'option nommée `{option}`")
            }
            Self::AutocompleteAlreadyListed(option) => format!(
                "l'option `{option}` a déjà une liste de choix ou de suggestions : retirez-la, ou retirez son déclencheur"
            ),
            Self::DuplicateAutocomplete(option) => {
                format!("l'option `{option}` a déjà un déclencheur pour ses suggestions")
            }
            Self::InvalidCalendarTime => {
                "un déclencheur de calendrier a besoin d'une heure entre 00:00 et 23:59".to_owned()
            }
            Self::InvalidCalendarTimezone(name) => {
                format!("`{name}` n'est pas un fuseau horaire : utilisez un nom comme Europe/Paris")
            }
            Self::NoCalendarWeekday => {
                "un déclencheur de calendrier a besoin d'au moins un jour de la semaine".to_owned()
            }
            Self::InvalidCalendarDay => {
                "un déclencheur de calendrier a besoin d'un jour du mois entre 1 et 31".to_owned()
            }
            Self::DuplicateOnError => {
                "un programme ne peut avoir qu'un déclencheur pour les exécutions échouées"
                    .to_owned()
            }
            Self::EmptyCommandContexts => {
                "une commande doit avoir au moins un contexte Discord".to_owned()
            }
            Self::EmptyCommandIntegrationTypes => {
                "une commande doit avoir au moins un type d'installation Discord".to_owned()
            }
            Self::PrivateChannelRequiresUserInstall => {
                "les commandes PRIVATE_CHANNEL demandent USER_INSTALL".to_owned()
            }
            Self::UnknownLocale(locale) => {
                format!(
                    "`{locale}` n'est pas une langue dans laquelle Discord traduit les commandes"
                )
            }
            Self::InvalidNameLocalization(locale) => {
                format!("la traduction `{locale}` du nom n'est pas un nom de commande valide")
            }
            Self::InvalidDescriptionLocalization(locale) => {
                format!("la traduction `{locale}` de la description doit faire 1 à 100 caractères")
            }
            Self::MenuDescriptionLocalization => {
                "les commandes de menu n'ont pas de description à traduire".to_owned()
            }
            Self::InvalidChoiceLocalization(locale) => {
                format!("la traduction `{locale}` d'un choix doit faire 1 à 100 caractères")
            }
            Self::ConflictingLocalization(command, locale) => format!(
                "`{command}` a deux traductions `{locale}` différentes : ses sous-commandes doivent partager la même"
            ),
            Self::ConflictingSubcommandAvailability(command) => format!(
                "toutes les sous-commandes de `/{command}` doivent être disponibles aux mêmes endroits"
            ),
            Self::DuplicateCommand(command) => {
                format!("la commande `/{command}` est définie deux fois")
            }
            Self::DuplicateSubcommand(command) => {
                format!("la sous-commande `/{command}` est définie deux fois")
            }
            Self::MixedSubcommands(command) => format!(
                "la commande `/{command}` ne peut pas avoir à la fois ses propres actions et des sous-commandes"
            ),
            Self::ConflictingSubcommandGroup(name, command) => format!(
                "le groupe ou nom de sous-commande `{name}` est en conflit dans `/{command}`"
            ),
            Self::TooManySubcommands => format!(
                "une commande slash peut avoir au plus {MAX_OPTIONS} sous-commandes ou groupes"
            ),
            Self::CommandTooLong(command) => format!(
                "la commande `/{command}` dépasse le total de {MAX_COMMAND_TOTAL_LEN} caractères autorisé par Discord pour les noms, descriptions et choix"
            ),
            Self::DuplicateContextCommand(kind, command) => format!(
                "la commande de menu {} `{command}` est définie deux fois",
                word(kind)
            ),
            Self::InvalidComponentId(id) => format!(
                "`{id}` n'est pas un ID de composant valide : utilisez 1 à {MAX_CUSTOM_ID_LEN} caractères, sans `disblock:` au début"
            ),
            Self::InvalidFeed => {
                "un abonnement RSS demande une URL de flux HTTPS publique, fixe et unique"
                    .to_owned()
            }
            Self::InvalidVoiceChannelId(id) => {
                format!("`{id}` n'est pas un ID de salon vocal valide")
            }
            Self::DuplicateButton(id) => format!("le bouton `{id}` est défini deux fois"),
            Self::DuplicateSelectMenu(id) => {
                format!("le menu de choix `{id}` est défini deux fois")
            }
            Self::DuplicateModal(id) => format!("le formulaire `{id}` est défini deux fois"),
            Self::InvalidDescription => {
                "les descriptions doivent faire 1 à 100 caractères".to_owned()
            }
            Self::TooManyOptions => {
                format!("une commande peut avoir au plus {MAX_OPTIONS} options")
            }
            Self::DuplicateOption(name) => format!("l'option `{name}` est définie deux fois"),
            Self::RequiredAfterOptional(name) => {
                format!("l'option obligatoire `{name}` doit venir avant les options facultatives")
            }
            Self::ChoicesUnsupported(name) => format!(
                "l'option `{name}` n'accepte des choix que si elle est de type texte, nombre entier ou nombre décimal"
            ),
            Self::TooManyChoices(name) => {
                format!("l'option `{name}` peut avoir au plus {MAX_CHOICES} choix")
            }
            Self::ChoicesAndAutocompleteConflict(name) => format!(
                "l'option `{name}` ne peut pas avoir à la fois des choix fixes et des suggestions automatiques"
            ),
            Self::InvalidChoice(name, choice) => {
                format!("l'option `{name}` a un choix non valide `{choice}`")
            }
            Self::UnsupportedOptionConstraint(name, constraint) => {
                format!("l'option `{name}` n'accepte que {}", word(constraint))
            }
            Self::InvalidOptionConstraint(name, constraint) => {
                format!(
                    "l'option `{name}` a une limite non valide : {}",
                    word(constraint)
                )
            }
            Self::InvalidOptionConstraintBounds(name, constraint) => format!(
                "l'option `{name}` a un minimum plus grand que son maximum : {}",
                word(constraint)
            ),
            Self::TooManyAttachmentFileTypes(name) => format!(
                "l'option `{name}` peut filtrer au plus {MAX_ATTACHMENT_FILE_TYPES} types de fichier"
            ),
            Self::InvalidPattern => {
                format!("le texte recherché doit faire 1 à {MAX_PATTERN_LEN} caractères")
            }
            Self::InvalidEmoji(emoji) => invalid_emoji(emoji),
            Self::InvalidMessageId(id) => {
                format!("`{id}` n'est pas un ID de message Discord valide")
            }
            Self::InvalidRuleId(id) => format!("`{id}` n'est pas un ID de règle AutoMod valide"),
            Self::InvalidSchedule => {
                "les déclencheurs programmés doivent s'exécuter toutes les 1 minute à 30 jours"
                    .to_owned()
            }
            Self::DuplicateWebhook(name) => {
                format!("le webhook entrant `{name}` est défini deux fois")
            }
            Self::InvalidWebhookSignatureHeader(name) => format!(
                "l'en-tête de signature du webhook `{name}` n'est pas un nom d'en-tête HTTP valide"
            ),
            Self::InvalidWebhookTimestampHeader(name) => format!(
                "l'en-tête de date du webhook `{name}` n'est pas un nom d'en-tête HTTP valide"
            ),
            Self::NoActions => "un déclencheur doit avoir au moins une action".to_owned(),
            Self::TooManySteps => {
                format!("un déclencheur peut avoir au plus {MAX_STEPS} étapes")
            }
            Self::DuplicateSubflow(name) => format!("le sous-flux `{name}` est défini deux fois"),
            Self::EmptySubflow(name) => {
                format!("le sous-flux `{name}` doit avoir au moins une action")
            }
            Self::InvalidSubflowParameters(name) => format!(
                "le sous-flux `{name}` a des paramètres non valides ou en double (au plus {MAX_SUBFLOW_PARAMETERS} noms en minuscules)"
            ),
            Self::TooDeep => {
                format!("les blocs `si` peuvent être imbriqués au plus {MAX_NESTING} fois")
            }
            Self::Step { path, reason } => format!(
                "{} : {}",
                path.replace("step ", "étape ")
                    .replace("case ", "cas ")
                    .replace("then", "alors")
                    .replace("else", "sinon"),
                reason.french()
            ),
        }
    }
}

impl French for StepError {
    fn french(&self) -> String {
        match self {
            Self::InvalidVoiceUserLimit => format!(
                "un salon vocal accepte 1 à {MAX_VOICE_USER_LIMIT} membres, ou un nombre illimité"
            ),
            Self::UnknownFeed => {
                "ajoutez d'abord un déclencheur de nouvel article RSS pour ce flux".to_owned()
            }
            Self::ConfirmNotLast => {
                "l'exécution s'arrête quand elle demande une confirmation : mettez la suite dans la branche oui ou non".to_owned()
            }
            Self::InvalidPageItems => {
                format!("une page peut contenir 1 à {MAX_PAGE_ITEMS} éléments")
            }
            Self::SuggestionsOnlyRead => {
                "les suggestions sont calculées pendant que le membre écrit : seules la logique, les valeurs, les variables de cette exécution et la lecture des variables enregistrées sont possibles".to_owned()
            }
            Self::EmptyMessage => {
                "un message doit avoir un texte, un embed, un sondage ou un fichier".to_owned()
            }
            Self::EmptyUpdate => {
                "une modification doit avoir un texte, un embed ou au moins un composant".to_owned()
            }
            Self::ContentTooLong => {
                format!("un message peut faire au plus {MAX_MESSAGE_LEN} caractères")
            }
            Self::TextTooLong => {
                format!("un texte peut faire au plus {MAX_MESSAGE_LEN} caractères")
            }
            Self::InvalidId(id) => format!("`{id}` n'est pas un ID Discord valide"),
            Self::InvalidDecimal(value) => {
                format!("`{value}` n'est pas un nombre décimal exact valide")
            }
            Self::InvalidEmoji(emoji) => invalid_emoji(emoji),
            Self::NotAvailable { action, trigger } => format!(
                "« {} » ne peut pas être utilisé avec le déclencheur « {} »",
                word(action),
                word(trigger)
            ),
            Self::ModalNotFirstResponse => {
                "un formulaire doit s'ouvrir avant toute réponse, modification ou attente".to_owned()
            }
            Self::DeferNotFirstResponse => {
                "une réponse différée doit venir avant toute réponse, modification, ouverture de formulaire ou attente"
                    .to_owned()
            }
            Self::InvalidVariableName(name) => format!(
                "`{name}` n'est pas un nom de variable valide : utilisez 1 à 32 lettres minuscules, chiffres ou `_`"
            ),
            Self::AtomicVariableMustBePersistent => {
                "comparer et définir une variable demande une portée conservée".to_owned()
            }
            Self::TtlVariableMustBePersistent => {
                "une variable qui expire demande une portée conservée".to_owned()
            }
            Self::AdvancedStorageMustBePersistent => {
                "les verrous et les classements demandent une portée conservée".to_owned()
            }
            Self::InvalidMutexName(name) => format!(
                "`{name}` n'est pas un nom de verrou valide : utilisez 1 à 24 lettres minuscules, chiffres ou `_`"
            ),
            Self::InvalidMutexTtl => {
                format!("un verrou doit durer entre 1 et {MAX_MUTEX_TTL_SECONDS} secondes")
            }
            Self::InvalidSamplingRate => {
                "le taux d'échantillonnage doit être entre 1 et 100 %".to_owned()
            }
            Self::InvalidScoreboardLimit => {
                "la limite d'un classement doit être entre 1 et 100".to_owned()
            }
            Self::TransactionOnlyStorage => {
                "une transaction ne peut contenir que des changements de variables".to_owned()
            }
            Self::VariableKeysMustBePersistent => {
                "lister les noms de variables demande une portée conservée".to_owned()
            }
            Self::StoredVariableMustBePersistent => {
                "lire une variable au nom calculé demande une portée conservée".to_owned()
            }
            Self::SetStoredVariableMustBePersistent => {
                "écrire une variable au nom calculé demande une portée conservée".to_owned()
            }
            Self::TaskIdMustBePersistent => {
                "l'ID d'une tâche programmée doit être gardé dans une variable conservée".to_owned()
            }
            Self::InvalidVariablePrefix(prefix) => format!(
                "`{prefix}` n'est pas un préfixe de variable valide : utilisez jusqu'à 32 lettres minuscules, chiffres ou `_`"
            ),
            Self::UnknownOption(name) => format!("cette commande n'a pas d'option `{name}`"),
            Self::InvalidWait => {
                format!("une attente doit durer 1 à {MAX_WAIT_SECONDS} secondes")
            }
            Self::InvalidDiscordReadLimit(limit) => format!(
                "une lecture de Discord doit demander entre 1 et 100 résultats (ici {limit})"
            ),
            Self::InvalidHttpTimeout => format!(
                "le délai d'une requête HTTP doit être entre 1 et {MAX_HTTP_TIMEOUT_SECONDS} secondes"
            ),
            Self::InvalidHttpRetryAttempts => format!(
                "une requête HTTP peut être tentée entre 1 et {MAX_HTTP_RETRY_ATTEMPTS} fois"
            ),
            Self::InvalidHttpRetryBackoff => format!(
                "l'attente entre deux tentatives HTTP doit être entre 1 et {MAX_HTTP_BACKOFF_SECONDS} secondes"
            ),
            Self::InvalidHttpPageParameter => {
                "le paramètre de page de la pagination HTTP n'est pas valide".to_owned()
            }
            Self::InvalidHttpPageCount => format!(
                "la pagination HTTP doit charger entre 1 et {MAX_HTTP_PAGES} pages"
            ),
            Self::InvalidTemporaryMessageExpiry => format!(
                "un message temporaire doit être supprimé après 1 à {MAX_TEMPORARY_MESSAGE_SECONDS} secondes"
            ),
            Self::InvalidReplacements => format!(
                "un bloc qui remplace tout demande 1 à {MAX_TEXT_REPLACEMENTS} remplacements"
            ),
            Self::InvalidSwitchCases => "un bloc selon la valeur demande 1 à 10 cas".to_owned(),
            Self::InvalidTimeout => format!(
                "une exclusion temporaire doit durer 1 à {MAX_TIMEOUT_SECONDS} secondes"
            ),
            Self::ExpressionTooDeep => format!(
                "les valeurs peuvent être imbriquées au plus {MAX_EXPR_DEPTH} fois"
            ),
            Self::TooManyEmbeds => format!("un message peut avoir au plus {MAX_EMBEDS} embeds"),
            Self::EmptyEmbed => {
                "un embed doit avoir un titre, une description, un auteur, un pied de page, une image ou un champ"
                    .to_owned()
            }
            Self::EmbedTooLarge => format!(
                "les embeds d'un message peuvent totaliser au plus {MAX_EMBED_TOTAL_LEN} caractères"
            ),
            Self::FieldRequired { field } => format!("ce texte ne peut pas être vide : {}", word(field)),
            Self::FieldTooLong { field, max } => {
                format!("ce texte peut faire au plus {max} caractères : {}", word(field))
            }
            Self::TooManyEmbedFields => {
                format!("un embed peut avoir au plus {MAX_EMBED_FIELDS} champs")
            }
            Self::InvalidColor(color) => {
                format!("`{color}` n'est pas une couleur hexadécimale valide comme `#5865F2`")
            }
            Self::InvalidUrl(url) => {
                format!("`{url}` n'est pas une URL http:// ou https:// valide")
            }
            Self::InvalidGuildIcon => {
                "l'icône du serveur doit être une image PNG, JPEG, WebP ou GIF non vide, en data URI base64"
                    .to_owned()
            }
            Self::InvalidEmojiImage => {
                "l'image de l'emoji doit être un PNG, JPEG, WebP ou GIF non vide, en data URI base64"
                    .to_owned()
            }
            Self::InvalidStickerFile => {
                "le fichier de l'autocollant doit être du Base64 non vide".to_owned()
            }
            Self::StickerFileTooLarge => {
                "le fichier de l'autocollant peut peser au plus 512 Kio".to_owned()
            }
            Self::EmptyGuildUpdate => {
                "une modification du serveur doit avoir un nom ou une icône".to_owned()
            }
            Self::InvalidRolePosition => {
                format!("la position d'un rôle doit être entre 1 et {MAX_ROLE_POSITION}")
            }
            Self::WidgetChannelConflict => {
                "une modification du widget ne peut pas à la fois choisir et retirer le salon d'invitation"
                    .to_owned()
            }
            Self::RulesChannelConflict => {
                "une modification du salon du règlement ne peut pas à la fois choisir et retirer un salon"
                    .to_owned()
            }
            Self::EmptyRulesChannelUpdate => {
                "une modification du salon du règlement doit choisir un salon ou demander à le retirer"
                    .to_owned()
            }
            Self::PublicUpdatesChannelConflict => {
                "une modification du salon des nouveautés ne peut pas à la fois choisir et retirer un salon"
                    .to_owned()
            }
            Self::EmptyPublicUpdatesChannelUpdate => {
                "une modification du salon des nouveautés doit choisir un salon ou demander à le retirer"
                    .to_owned()
            }
            Self::SystemChannelConflict => {
                "une modification du salon système ne peut pas à la fois choisir et retirer un salon"
                    .to_owned()
            }
            Self::EmptySystemChannelUpdate => {
                "une modification du salon système doit choisir un salon ou demander à le retirer"
                    .to_owned()
            }
            Self::TooManyComponentRows => format!(
                "un message peut avoir au plus {MAX_COMPONENT_ROWS} rangées de composants"
            ),
            Self::LayoutWithEmbedsOrPoll => {
                "un message avec des textes, sections, galeries, séparateurs ou conteneurs ne peut pas avoir d'embed ni de sondage".to_owned()
            }
            Self::TooManyLayoutComponents => format!(
                "un message peut avoir au plus {MAX_LAYOUT_COMPONENTS} composants, en comptant son texte, ses fichiers, chaque bouton et ce que contiennent les conteneurs et les sections"
            ),
            Self::LayoutTextTooLong => format!(
                "les textes d'un message font au plus {MAX_LAYOUT_TEXT_LEN} caractères au total"
            ),
            Self::InvalidContainer => {
                "un conteneur a besoin d'au moins un composant, et ne peut pas contenir un autre conteneur".to_owned()
            }
            Self::InvalidGallery => {
                format!("une galerie a besoin de 1 à {MAX_GALLERY_IMAGES} images")
            }
            Self::InvalidRowButtons => {
                format!("une rangée doit avoir 1 à {MAX_ROW_BUTTONS} boutons")
            }
            Self::InvalidComponentId(id) => format!(
                "`{id}` n'est pas un ID de composant valide : utilisez 1 à {MAX_CUSTOM_ID_LEN} caractères, sans `disblock:` au début"
            ),
            Self::DuplicateComponentId(id) => {
                format!("l'ID de composant `{id}` est utilisé plusieurs fois dans ce message")
            }
            Self::EmptyButton => "un bouton doit avoir un libellé ou un emoji".to_owned(),
            Self::InvalidSelectOptionCount => {
                format!("un menu de choix doit avoir 1 à {MAX_SELECT_OPTIONS} options")
            }
            Self::InvalidSelectBounds { min, max, options } => format!(
                "le minimum et le maximum de choix d'un menu doivent être entre 1 et {options} (ici {min}..{max})"
            ),
            Self::DuplicateSelectValue(value) => {
                format!("la valeur d'option `{value}` est utilisée deux fois dans ce menu")
            }
            Self::TooManyDefaultOptions => {
                "plus d'options sont cochées par défaut que le maximum de choix autorisé".to_owned()
            }
            Self::InvalidModalInputCount => {
                format!("un formulaire doit avoir 1 à {MAX_MODAL_INPUTS} champs de texte")
            }
            Self::InvalidModalInputBounds(id, min, max) => format!(
                "la longueur minimale ({min}) du champ `{id}` ne peut pas dépasser sa longueur maximale ({max})"
            ),
            Self::DuplicateModalInputId(id) => {
                format!("l'ID de champ `{id}` est utilisé plusieurs fois dans ce formulaire")
            }
            Self::InvalidPollAnswerCount => {
                format!("un sondage doit avoir 1 à {MAX_POLL_ANSWERS} réponses")
            }
            Self::InvalidPollDuration => {
                format!("un sondage doit durer 1 à {MAX_POLL_HOURS} heures")
            }
            Self::TooManyAttachments => {
                format!("un message peut avoir au plus {MAX_ATTACHMENTS} fichiers")
            }
            Self::TooManyMessageFiles => format!(
                "un message peut avoir au plus {MAX_ATTACHMENTS} fichiers, en comptant les images de votre Cloud qu'il affiche"
            ),
            Self::InvalidFilename(name) => format!("`{name}` n'est pas un nom de fichier valide"),
            Self::CanvasWithContent => {
                "un fichier est soit un texte, soit une image, pas les deux".to_owned()
            }
            Self::TooManyMessageCanvases => {
                format!("un message peut avoir au plus {MAX_MESSAGE_CANVASES} images")
            }
            Self::UnknownCanvas(_) => "l'image à envoyer n'existe plus".to_owned(),
            Self::UnknownCanvasArg(name) => format!("`{name}` n'est pas un argument de l'image"),
            Self::InvalidCanvasEmbed => {
                "une seule image peut être affichée dans l'embed, et le message doit avoir un embed"
                    .to_owned()
            }
            Self::InvalidArchiveDuration => {
                "l'archivage automatique doit être de 60, 1440, 4320 ou 10080 minutes".to_owned()
            }
            Self::InvalidBulkDeleteCount => {
                "le nombre de messages à supprimer doit être entre 2 et 100".to_owned()
            }
            Self::InvalidSlowmode => {
                format!("le mode lent doit être entre 0 et {MAX_SLOWMODE_SECONDS} secondes")
            }
            Self::EmptyThreadUpdate => {
                "une modification de fil doit changer au moins le nom, l'archivage ou le verrouillage"
                    .to_owned()
            }
            Self::EmptyChannelUpdate => {
                "une modification de salon doit changer au moins le nom, le sujet ou le mode lent"
                    .to_owned()
            }
            Self::MissingVoiceChannel => {
                "un déplacement vocal demande l'ID du salon vocal de destination".to_owned()
            }
            Self::InvalidAutoModKeywords => format!(
                "une règle AutoMod demande 1 à {MAX_AUTOMOD_KEYWORDS} mots-clés séparés par des virgules (au plus {MAX_AUTOMOD_KEYWORD_LEN} caractères chacun)"
            ),
            Self::InvalidInviteAge => format!(
                "la durée d'une invitation doit être entre 0 et {MAX_INVITE_AGE_SECONDS} secondes"
            ),
            Self::InvalidInviteUses => format!(
                "le nombre d'utilisations d'une invitation doit être entre 0 et {MAX_INVITE_USES}"
            ),
            Self::InvalidInviteCode => {
                "un code d'invitation ne peut être ni vide ni contenir d'espaces".to_owned()
            }
            Self::InvalidEventTiming => format!(
                "un événement doit être programmé entre 1 et {MAX_EVENT_OFFSET_MINUTES} minutes"
            ),
            Self::UnknownSubflow(name) => format!("aucun sous-flux nommé `{name}` n'est défini"),
            Self::UnknownCustomEvent(name) => {
                format!("aucun événement personnalisé nommé `{name}` n'est défini")
            }
            Self::InvalidCustomEventName(name) => {
                format!("`{name}` n'est pas un nom d'événement personnalisé valide")
            }
            Self::SubflowArgumentCount {
                name,
                expected,
                actual,
            } => format!("le sous-flux `{name}` attend {expected} argument(s), reçu {actual}"),
            Self::SubflowCycle(name) => {
                format!("le sous-flux `{name}` ne peut pas s'appeler lui-même")
            }
            Self::SubflowTooDeep => format!(
                "les sous-flux peuvent être imbriqués au plus sur {MAX_SUBFLOW_DEPTH} niveaux"
            ),
            Self::InvalidRandomChoices => format!(
                "un choix au hasard demande 1 à {MAX_RANDOM_CHOICE_ITEMS} éléments séparés par des virgules"
            ),
            Self::BreakOutsideLoop => {
                "arrêter la boucle ne s'utilise que dans une boucle".to_owned()
            }
            Self::ContinueOutsideLoop => {
                "passer au tour suivant ne s'utilise que dans une boucle".to_owned()
            }
            Self::ReturnOutsideSubflow => {
                "renvoyer une valeur ne s'utilise que dans un sous-flux".to_owned()
            }
            Self::InvalidWhileTurns => {
                format!("une boucle « tant que » peut faire entre 1 et {MAX_REPEAT_COUNT} tours")
            }
            Self::InvalidSeparator => {
                "le séparateur d'une liste doit faire 1 à 16 caractères".to_owned()
            }
            Self::DuplicateNativeForEachLocal => {
                "les noms de l'élément et de l'index d'une boucle doivent être différents".to_owned()
            }
            Self::InvalidCooldown(_) => format!(
                "un délai de récupération doit être entre 1 et {MAX_COOLDOWN_SECONDS} secondes"
            ),
            Self::InvalidParallelActions => format!(
                "un bloc en parallèle demande 2 à {MAX_PARALLEL_ACTIONS} actions sortantes indépendantes"
            ),
            Self::InvalidWrappedAction => {
                "réessayer et limiter la durée demandent exactement une action sortante sûre"
                    .to_owned()
            }
            Self::InvalidFlowRetryAttempts => format!(
                "le nombre de tentatives doit être entre 1 et {MAX_FLOW_RETRY_ATTEMPTS}"
            ),
            Self::InvalidFlowRetryBackoff => format!(
                "l'attente entre deux tentatives doit être entre 1 et {MAX_FLOW_RETRY_BACKOFF_SECONDS} secondes"
            ),
            Self::InvalidFlowTimeout => format!(
                "la durée limite d'une action doit être entre 1 et {MAX_FLOW_TIMEOUT_SECONDS} secondes"
            ),
            Self::DebounceMustBePersistent => {
                "un anti-rebond demande une portée conservée".to_owned()
            }
            Self::InvalidVariableTtl(_) => format!(
                "une variable doit expirer après 1 à {MAX_VARIABLE_TTL_SECONDS} secondes"
            ),
            Self::InvalidHttpUrl(problem) => {
                format!("l'URL de la requête HTTP {}", word(problem))
            }
            Self::InvalidHttpHeader(problem) => {
                format!("en-tête HTTP non valide : {}", problem.fr)
            }
            Self::InvalidHttpQuery(problem) => {
                format!("paramètre d'URL non valide : {}", problem.fr)
            }
            Self::ConflictingHttpBodies => {
                "une requête HTTP a soit un corps texte, soit un corps JSON, pas les deux".to_owned()
            }
            Self::InvalidWebhookStatus(status) => {
                format!("le statut de réponse HTTP `{status}` doit être entre 200 et 599")
            }
        }
    }
}
