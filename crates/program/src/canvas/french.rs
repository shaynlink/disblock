//! The French of this module's errors.

use super::*;
use crate::french::French;

impl French for CanvasError {
    fn french(&self) -> String {
        match self {
            Self::InvalidName => {
                format!("elle doit avoir un nom d'au plus {MAX_CANVAS_NAME_LEN} caractères")
            }
            Self::InvalidSize => format!(
                "ses côtés doivent faire entre {MIN_CANVAS_SIDE} et {MAX_CANVAS_SIDE} pixels"
            ),
            Self::TooManyArgs => format!("elle peut avoir au plus {MAX_CANVAS_ARGS} arguments"),
            Self::InvalidArgName(name) => format!(
                "`{name}` n'est pas un nom d'argument valide : utilisez des lettres, des chiffres et _"
            ),
            Self::DuplicateArg(name) => format!("deux arguments s'appellent `{name}`"),
            Self::DefaultTooLong(name) => {
                format!("la valeur par défaut de `{name}` est trop longue")
            }
            Self::TooManyElements => {
                format!("elle peut avoir au plus {MAX_CANVAS_ELEMENTS} éléments")
            }
            Self::TooManyImages => {
                format!("elle peut montrer au plus {MAX_CANVAS_IMAGES} images")
            }
            Self::TooManyShadows => {
                format!("au plus {MAX_CANVAS_SHADOWS} éléments peuvent avoir une ombre")
            }
            Self::Background(reason) => format!("fond : {}", reason.french()),
            Self::Element(index, reason) => format!("élément {index} : {}", reason.french()),
        }
    }
}

impl French for ElementError {
    fn french(&self) -> String {
        match self {
            Self::Formula(formula, reason) => format!("dans `{formula}`, {}", reason.french()),
            Self::InvalidColor(color) => {
                format!("`{color}` n'est pas une couleur comme #5865F2")
            }
            Self::InvalidImage(url) => {
                format!(
                    "`{url}` n'est ni une adresse d'image qui commence par https://, ni une image de votre Cloud"
                )
            }
            Self::TextTooLong => {
                format!("son texte dépasse {MAX_CANVAS_TEXT_LEN} caractères")
            }
            Self::InvalidPath => format!(
                "un dessin a entre 2 et {MAX_CANVAS_PATH_POINTS} points, à l'intérieur de son cadre"
            ),
        }
    }
}
