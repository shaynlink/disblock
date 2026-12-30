//! Messages in both languages of the dashboard.
//!
//! An error's English is its [`Display`](std::fmt::Display), and its French the [`French`]
//! implementation beside it. Those matches have no catch-all arm, so an error added without
//! its French does not compile.

use std::fmt;

/// A message in both languages of the dashboard. It displays in English, for logs.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Bilingual {
    pub en: String,
    pub fr: String,
}

impl Bilingual {
    pub fn new(en: impl Into<String>, fr: impl Into<String>) -> Self {
        Self {
            en: en.into(),
            fr: fr.into(),
        }
    }
}

impl fmt::Display for Bilingual {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.en)
    }
}

impl std::error::Error for Bilingual {}

/// An error that also reads in French.
pub trait French: fmt::Display {
    fn french(&self) -> String;

    fn bilingual(&self) -> Bilingual {
        Bilingual::new(self.to_string(), self.french())
    }
}

pub(crate) fn invalid_emoji(emoji: &str) -> String {
    format!("`{emoji}` n'est ni un emoji Unicode ni un emoji personnalisé écrit `nom:id`")
}

/// The French of a word the compiler or the run inserts in an error: a trigger,
/// an action, a field or a limit.
pub(crate) fn word(english: &'static str) -> &'static str {
    match english {
        "user" => "utilisateur",
        "member" => "membre",
        "delete message" => "supprimer le message",
        "must start with https:// or a template placeholder" => {
            "doit commencer par https:// ou par un placeholder"
        }
        "slash command" => "commande slash",
        "user menu command" => "commande de menu utilisateur",
        "message menu command" => "commande de menu message",
        "modal submit" => "formulaire envoyé",
        "member join" => "arrivée d'un membre",
        "member leave" => "départ d'un membre",
        "member update" => "membre modifié",
        "member ban" => "membre banni",
        "member unban" => "membre débanni",
        "message contains" => "le message contient",
        "message created" => "message posté",
        "message edited" => "message modifié",
        "message deleted" => "message supprimé",
        "reaction added" => "réaction ajoutée",
        "reaction removed" => "réaction retirée",
        "thread created" => "fil créé",
        "channel created" => "salon créé",
        "channel updated" => "salon modifié",
        "channel deleted" => "salon supprimé",
        "role created" => "rôle créé",
        "role updated" => "rôle modifié",
        "role deleted" => "rôle supprimé",
        "invite created" => "invitation créée",
        "invite deleted" => "invitation supprimée",
        "scheduled event changed" => "événement programmé modifié",
        "audit log entry created" => "entrée du journal d'audit",
        "stage instance changed" => "conférence modifiée",
        "webhooks updated" => "webhooks modifiés",
        "server expressions updated" => "emojis ou autocollants modifiés",
        "AutoMod execution" => "action d'AutoMod",
        "poll vote added" => "vote à un sondage",
        "poll vote removed" => "vote retiré d'un sondage",
        "voice state update" => "état vocal modifié",
        "voice join" => "arrivée dans un salon vocal",
        "voice leave" => "départ d'un salon vocal",
        "voice move" => "changement de salon vocal",
        "failed run" => "exécution échouée",
        "suggestions" => "suggestions de réponses",
        "button click" => "clic sur un bouton",
        "select menu" => "menu de choix",
        "scheduled task" => "tâche programmée",
        "custom event" => "événement personnalisé",
        "RSS item" => "article RSS",
        "RSS item field" => "champ d'article RSS",
        "feed URLs cannot contain secrets or fragments" => {
            "l'URL d'un flux ne peut contenir ni secret ni fragment"
        }
        "incoming webhook" => "webhook entrant",
        "subflow" => "sous-flux",
        "create AutoMod rule" => "créer une règle AutoMod",
        "create channel" => "créer un salon",
        "create role" => "créer un rôle",
        "create scheduled event" => "programmer un événement",
        "create server emoji" => "créer un emoji du serveur",
        "create server sticker" => "créer un autocollant du serveur",
        "create stage instance" => "démarrer une conférence",
        "create thread from message" => "ouvrir un fil sur le message",
        "defer interaction" => "différer la réponse",
        "delete AutoMod rule" => "supprimer une règle AutoMod",
        "delete original interaction response" => "supprimer la réponse d'origine",
        "delete role" => "supprimer un rôle",
        "delete scheduled event" => "supprimer un événement",
        "delete server emoji" => "supprimer un emoji du serveur",
        "delete server sticker" => "supprimer un autocollant du serveur",
        "delete stage instance" => "terminer une conférence",
        "delete webhook" => "supprimer un webhook",
        "edit original interaction response" => "modifier la réponse d'origine",
        "interaction follow-up" => "réponse de plus",
        "open modal" => "ouvrir un formulaire",
        "react" => "réagir",
        "reply" => "répondre",
        "ask for a confirmation" => "demander confirmation",
        "show pages" => "montrer des pages",
        "suggest choices" => "proposer des choix",
        "create temporary voice channel" => "créer un salon vocal temporaire",
        "page title" => "titre des pages",
        "warning reason" => "raison de l'avertissement",
        "set role position" => "changer la position d'un rôle",
        "update AutoMod rule" => "modifier une règle AutoMod",
        "update message" => "modifier le message",
        "update role" => "modifier un rôle",
        "update scheduled event" => "modifier un événement",
        "update server" => "modifier le serveur",
        "update server emoji" => "modifier un emoji du serveur",
        "update server public updates channel" => "modifier le salon des nouveautés",
        "update server rules channel" => "modifier le salon du règlement",
        "update server sticker" => "modifier un autocollant du serveur",
        "update server system channel" => "modifier le salon système",
        "update server widget" => "modifier le widget du serveur",
        "update stage instance" => "modifier une conférence",
        "update webhook" => "modifier un webhook",
        "webhook response" => "réponse au webhook",
        "server action" => "action de serveur",
        "saved variable" => "variable conservée",
        "dynamic task ID" => "ID de tâche programmée",
        "saved debounce" => "anti-rebond conservé",
        "selected value" => "valeur choisie",
        "modal field" => "champ de formulaire",
        "target" => "cible",
        "custom event payload" => "données d'événement personnalisé",
        "webhook payload" => "données du webhook",
        "webhook header" => "en-tête du webhook",
        "role check" => "vérification de rôle",
        "permission check" => "vérification de permission",
        "minimum and maximum values for integer or decimal options" => {
            "des valeurs minimale et maximale si elle est un nombre"
        }
        "minimum and maximum lengths for text options" => {
            "des longueurs minimale et maximale si elle est un texte"
        }
        "channel type filters for channel options" => "des types de salon si elle est un salon",
        "attachment type filters for attachment options" => {
            "des types de fichier si elle est un fichier"
        }
        "value" => "valeur",
        "length" => "longueur",
        "attachment type filter" => "type de fichier",
        "cannot be empty" => "ne peut pas être vide",
        "must be at most 2048 characters" => "peut faire au plus 2048 caractères",
        "cannot contain whitespace or control characters" => {
            "ne peut contenir ni espaces ni caractères de contrôle"
        }
        "must use https:// (http:// is not allowed)" => {
            "doit utiliser https:// (http:// n'est pas autorisé)"
        }
        "must include a hostname" => "doit contenir un nom d'hôte",
        "cannot include username or password credentials" => {
            "ne peut pas contenir d'identifiant ni de mot de passe"
        }
        "cannot target localhost or internal addresses" => {
            "ne peut pas viser localhost ni une adresse interne"
        }
        "select option value" => "valeur d'une option de menu",
        "channel update" => "modification du salon",
        "AutoMod explanation" => "explication d'AutoMod",
        "AutoMod rule name" => "nom de la règle AutoMod",
        "Discord read auxiliary ID" => "ID secondaire de la lecture Discord",
        "Discord read identifier" => "ID de la lecture Discord",
        "audit reason" => "raison du journal d'audit",
        "channel name" => "nom du salon",
        "channel topic" => "sujet du salon",
        "debug message" => "message du journal",
        "direct message" => "message privé",
        "duration label" => "nom de la mesure",
        "emoji name" => "nom de l'emoji",
        "forum post title" => "titre du post de forum",
        "modal input label" => "libellé d'un champ de formulaire",
        "modal input placeholder" => "indication d'un champ de formulaire",
        "modal input value" => "valeur d'un champ de formulaire",
        "modal title" => "titre du formulaire",
        "moderation reason" => "raison de modération",
        "nickname" => "pseudo",
        "owner notification" => "message au propriétaire",
        "role name" => "nom du rôle",
        "scheduled event description" => "description de l'événement",
        "scheduled event location" => "lieu de l'événement",
        "scheduled event name" => "nom de l'événement",
        "scheduled event start timestamp" => "date de début de l'événement",
        "server name" => "nom du serveur",
        "stage topic" => "sujet de la conférence",
        "sticker description" => "description de l'autocollant",
        "sticker name" => "nom de l'autocollant",
        "sticker tags" => "mots associés à l'autocollant",
        "thread name" => "nom du fil",
        "trace label" => "nom de l'étape",
        "webhook name" => "nom du webhook",
        "webhook username" => "nom affiché du webhook",
        "attachment content" => "contenu du fichier",
        "button label" => "libellé du bouton",
        "embed author" => "auteur de l'embed",
        "embed description" => "description de l'embed",
        "embed field name" => "nom d'un champ de l'embed",
        "embed field value" => "valeur d'un champ de l'embed",
        "embed footer" => "pied de page de l'embed",
        "embed title" => "titre de l'embed",
        "image address" => "adresse d'une image",
        "image description" => "description d'une image",
        "poll answer" => "réponse du sondage",
        "poll question" => "question du sondage",
        "section text" => "texte d'une section",
        "select menu placeholder" => "indication du menu de choix",
        "select option description" => "description d'une option de menu",
        "select option label" => "libellé d'une option de menu",
        "text" => "texte",
        "invite code" => "code d'invitation",
        "persistent" => "conservée",
        "server" => "serveur",
        "channel" => "salon",
        _ => english,
    }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeSet;

    use regex::Regex;

    use super::*;
    use crate::{CompileError, HandlerError, StepError};

    /// The words the sources pass to errors as `&'static str`.
    fn words() -> BTreeSet<&'static str> {
        let sources = [
            include_str!("compile.rs"),
            include_str!("compile/commands.rs"),
            include_str!("compile/expr.rs"),
            include_str!("compile/messages.rs"),
            include_str!("compile/parse.rs"),
            include_str!("run.rs"),
            include_str!("run/render.rs"),
        ];
        let patterns = [
            r#"Self::\w+(?: \| Self::\w+)* => "([a-zA-Z ]+)","#,
            r#"(?:action|field): "([^"]+)""#,
            r#"MAX_\w+,\s*"([^"]+)""#,
            r#"self\.require\([^;"]*"([^"]+)""#,
            r#"InvalidHttpUrl\(\s*"([^"]+)""#,
            r#"OptionConstraint\w*\([^;"]*"([^"]+)""#,
            r#"(?:EmptyField|missing)\("([^"]+)"\)"#,
        ];
        patterns
            .iter()
            .flat_map(|pattern| {
                let pattern = Regex::new(pattern).expect("pattern");
                sources.iter().flat_map(move |source| {
                    pattern
                        .captures_iter(source)
                        .map(|found| found.get(1).expect("group").as_str())
                        .collect::<Vec<_>>()
                })
            })
            .collect()
    }

    #[test]
    fn every_word_inserted_in_an_error_has_its_french() {
        let same = ["bot", "emoji", "message", "option"];
        let words = words();
        assert!(words.len() > 100, "found only {} words", words.len());
        let missing: Vec<_> = words
            .into_iter()
            // Error messages themselves have placeholders, their words do not.
            .filter(|english| !english.contains('{'))
            .filter(|english| !same.contains(english) && word(english) == *english)
            .collect();
        assert_eq!(missing, Vec::<&str>::new());
    }

    #[test]
    fn an_error_reads_in_both_languages() {
        let error = CompileError::Handler {
            handler: 1,
            reason: HandlerError::Step {
                path: "step 2 › then › step 1 › case 3 › step 1".to_owned(),
                reason: StepError::NotAvailable {
                    action: "react",
                    trigger: "member join",
                },
            },
        };
        assert_eq!(
            error.bilingual(),
            Bilingual::new(
                "trigger #2: step 2 › then › step 1 › case 3 › step 1: `react` cannot be used with a `member join` trigger",
                "déclencheur n° 2 : étape 2 › alors › étape 1 › cas 3 › étape 1 : « réagir » ne peut pas être utilisé avec le déclencheur « arrivée d'un membre »",
            )
        );
    }
}
