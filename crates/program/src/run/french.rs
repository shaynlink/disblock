//! The French of this module's errors.

use super::*;
use crate::french::{French, invalid_emoji, word};

impl French for RunError {
    fn french(&self) -> String {
        match self {
            Self::InvalidXml => "XML non valide, ou trop gros".to_owned(),
            Self::InvalidFeed => "un flux RSS 2.0 ou Atom est attendu".to_owned(),
            Self::InvalidPages => {
                "les pages ont besoin d'une liste, ou d'un texte avec des virgules".to_owned()
            }
            Self::WarningsWithoutServer => {
                "les avertissements n'existent que sur un serveur".to_owned()
            }
            Self::WarnedMemberNotNamed => {
                "seuls les avertissements d'un membre nommé par l'événement peuvent servir : son auteur, sa cible, ou un membre saisi ou choisi".to_owned()
            }
            Self::TooManyWarnings => format!(
                "un membre peut avoir au plus {MAX_WARNINGS_PER_MEMBER} avertissements sur un serveur"
            ),
            Self::UnknownWarning(number) => {
                format!("le membre n'a pas d'avertissement numéro {number}")
            }
            Self::InvalidSuggestions => {
                "les suggestions ont besoin d'une liste, ou d'un texte avec des virgules".to_owned()
            }
            Self::CustomEventDepth => format!(
                "les événements personnalisés peuvent s'enchaîner au plus {MAX_CUSTOM_EVENT_DEPTH} fois"
            ),
            Self::NotANumber(value) => format!("`{value}` n'est pas un nombre"),
            Self::DivisionByZero => "division par zéro".to_owned(),
            Self::Overflow => "un nombre est devenu trop grand".to_owned(),
            Self::InvalidVariableName(name) => {
                format!("`{name}` n'est pas un nom de variable valide")
            }
            Self::InvalidNumericOperation => "opération numérique non valide".to_owned(),
            Self::InvalidJson => "valeur JSON non valide".to_owned(),
            Self::InvalidBase64 => "texte Base64 non valide".to_owned(),
            Self::InvalidEncoding => "ce texte n'est pas valide dans la base choisie".to_owned(),
            Self::InvalidNumberBase => {
                "la base d'un nombre doit être entre 2 et 36".to_owned()
            }
            Self::EmptySignatureKey => "une signature demande une clé".to_owned(),
            Self::SecretSignatureKey => {
                "la clé d'une signature ne peut pas être un secret du bot".to_owned()
            }
            Self::InvalidRegex => "expression régulière non valide".to_owned(),
            Self::InvalidTimestamp => "date Unix non valide".to_owned(),
            Self::InvalidUtcOffset => {
                "le décalage UTC doit être entre -840 et 840 minutes".to_owned()
            }
            Self::InvalidTimezone(name) => {
                format!("`{name}` n'est pas un fuseau horaire IANA reconnu")
            }
            Self::InvalidIsoDate => "date ISO-8601 non valide".to_owned(),
            Self::InvalidDateParts => "éléments de date UTC non valides".to_owned(),
            Self::NonexistentLocalDateTime => {
                "cette date et cette heure n'existent pas dans le fuseau horaire choisi".to_owned()
            }
            Self::TooManyEffects => {
                format!("une exécution peut faire au plus {MAX_EFFECTS} actions")
            }
            Self::TooMuchWork => "cette exécution en fait trop : ses boucles exécutent trop de blocs ou ses valeurs deviennent trop grandes".to_owned(),
            Self::WhileNotOver(turns) => {
                format!("la boucle « tant que » n'était pas terminée après {turns} tours")
            }
            Self::TooMuchWaiting => format!(
                "une exécution peut attendre au plus {MAX_TOTAL_WAIT_SECONDS} secondes au total"
            ),
            Self::WaitUntilTooFar => format!(
                "la date à attendre doit être dans moins de {MAX_WAIT_SECONDS} secondes"
            ),
            Self::LayoutTextTooLong => format!(
                "les textes du message dépassent {MAX_LAYOUT_TEXT_LEN} caractères une fois les variables remplacées"
            ),
            Self::EmptyMessage => {
                "un message est vide une fois les placeholders remplacés".to_owned()
            }
            Self::EmptyEmbed => "un embed est vide une fois les placeholders remplacés".to_owned(),
            Self::EmbedTooLarge => format!(
                "les embeds dépassent {MAX_EMBED_TOTAL_LEN} caractères une fois les placeholders remplacés"
            ),
            Self::EmptyButton => "un bouton n'a finalement ni libellé ni emoji".to_owned(),
            Self::InvalidEmoji(emoji) => invalid_emoji(emoji),
            Self::EmptyField(field) => format!(
                "ce texte est vide une fois les placeholders remplacés : {}",
                word(field)
            ),
            Self::InvalidMemberId => {
                "l'ID du membre n'est pas valide une fois les placeholders remplacés".to_owned()
            }
            Self::InvalidTargetId => {
                "l'ID Discord n'est pas valide une fois les placeholders remplacés".to_owned()
            }
            Self::InvalidRepeatCount(count) => {
                format!("le nombre de tours {count} doit être entre 0 et {MAX_REPEAT_COUNT}")
            }
            Self::InvalidNativeList => {
                "la boucle pour chaque valeur demande une liste".to_owned()
            }
            Self::InvalidCooldown(seconds) => format!(
                "le délai de récupération de {seconds} s doit être entre 1 et {MAX_COOLDOWN_SECONDS} s"
            ),
            Self::MissingDebounceScope(scope) => format!(
                "l'événement actuel n'a pas la portée demandée par l'anti-rebond : {}",
                word(scope)
            ),
            Self::InvalidVariableTtl(seconds) => format!(
                "l'expiration de la variable, {seconds} s, doit être entre 1 et {MAX_VARIABLE_TTL_SECONDS} s"
            ),
            Self::InvalidMutexTtl(seconds) => format!(
                "la durée du verrou, {seconds} s, doit être entre 1 et {MAX_MUTEX_TTL_SECONDS} s"
            ),
            Self::InvalidMetricIncrement(value) => {
                format!("un compteur doit augmenter d'au moins 1 (ici {value})")
            }
            Self::TooManyHttpRequests => format!(
                "un déclencheur peut lancer au plus {MAX_HTTP_REQUESTS_PER_RUN} requêtes HTTP"
            ),
            Self::InvalidHttpUrl => {
                "l'URL de la requête HTTP doit utiliser https://, sans espaces, une fois les placeholders remplacés"
                    .to_owned()
            }
            Self::HttpBodyTooLong => {
                format!("le corps de la requête HTTP dépasse {MAX_HTTP_BODY_LEN} caractères")
            }
            Self::WebhookResponseBodyTooLong => {
                format!("le corps de la réponse au webhook dépasse {MAX_HTTP_BODY_LEN} caractères")
            }
            Self::InvalidScheduledEventStart => {
                "le début d'un événement doit être une date Unix entre 1 minute et 30 jours à partir de maintenant"
                    .to_owned()
            }
            Self::AssertionFailed(message) if message == ASSERTION_FAILED => {
                "la vérification a échoué".to_owned()
            }
            Self::AssertionFailed(message) => format!("la vérification a échoué : {message}"),
            Self::Thrown(message) if message == THROWN => "erreur lancée par le flux".to_owned(),
            Self::Thrown(message) => format!("erreur lancée : {message}"),
        }
    }
}
