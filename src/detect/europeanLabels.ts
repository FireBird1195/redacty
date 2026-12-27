/**
 * Labels on Spanish, French, German, Italian and Portuguese papers: a rental
 * contract, a residence form, a payslip. Used by the rules that hide the
 * value next to a label. Every one needs its colon, or "le"/"am" for birth
 * dates, because most are also ordinary words ("Nombre", "Nom").
 */
const either = (words: string) =>
  words
    .split('|')
    .map((w) => `${w}|${w[0].toUpperCase()}${w.slice(1)}|${w.toUpperCase()}`)
    .join('|');

const START = '(?<![A-Za-zÀ-ÿ])';
/** "Pasaporte n.º:", "Passeport no :", "Nombre (completo):" */
const COLON = '(?:[ \\t]*\\([^)\\n]{1,25}\\))?(?:[ \\t]+(?:n\\.?[ºo°]\\.?|núm\\.?|nr\\.?|completo|complet|completa))?[ \\t]*:[ \\t]*';

const labelled = (labels: string, value: string) => new RegExp(`${START}(?:${either(labels)})${COLON}(${value})`, 'dg');

const WORD = "[A-ZÀ-ÖØ-Þ][A-Za-zÀ-ÿ'’.-]*";
const LINK = '(?:de|del|de la|de los|da|do|dos|das|di|du|von|van|der|zu|y|e|i)';

export const EUROPEAN_NAME = labelled(
  'nombre|nombre y apellidos|nombre completo|apellidos|apellidos y nombre|arrendatario|arrendataria|arrendador|arrendadora|inquilino|inquilina|titular|trabajador|trabajadora|paciente|firmado|' +
    'nom|prénom|prénoms|nom et prénom|nom et prénoms|nom de famille|locataire|bailleur|titulaire|salarié|salariée|' +
    'vorname|nachname|familienname|vor- und nachname|mieter|mieterin|vermieter|vermieterin|kontoinhaber|arbeitnehmer|' +
    'nome|cognome|nome e cognome|locatario|locatore|conduttore|intestatario|' +
    'nome completo|apelido|sobrenome|locador|arrendatário|senhorio',
  `${WORD}(?:[ ](?:${LINK}[ ])?${WORD}){0,4}`,
);

export const EUROPEAN_ADDRESS = labelled(
  'domicilio|dirección|direccion|domicilio actual|adresse|adresse postale|domicile|anschrift|wohnanschrift|wohnhaft|indirizzo|residenza|endereço|morada|residência',
  '[^\\n\\t:]{6,110}',
);

export const EUROPEAN_PASSPORT = labelled('pasaporte|passeport|numéro de passeport|reisepass|reisepassnummer|passnummer|passaporto|passaporte', '[A-Z0-9]{2,3}[ ]?[A-Z0-9]{4,8}');

/** Spanish DNI and NIE, French, Italian and Portuguese personal numbers, next to their label. */
export const EUROPEAN_ID = labelled(
  'DNI|NIE|NIF|DNI/NIE|NIE/DNI|documento de identidad|carte d’identité|carte d\'identité|numéro de sécurité sociale|personalausweis|personalausweisnummer|steuer-ID|codice fiscale|carta d’identità|carta d\'identità|cartão de cidadão|contribuinte',
  '[A-Z0-9][A-Z0-9 .-]{5,20}[A-Z0-9]',
);

const MONTH = '[A-Za-zÀ-ÿ]{3,10}\\.?';
export const EUROPEAN_BIRTH_DATE = new RegExp(
  `${START}(?:${either('fecha de nacimiento|f. nacimiento|f. de nacimiento|date de naissance|geburtsdatum|geburtstag|data di nascita|data de nascimento')})${COLON}(\\d{1,2}[ ]?[./-][ ]?\\d{1,2}[ ]?[./-][ ]?\\d{2,4}|\\d{1,2}\\.?[ ](?:de[ ])?${MONTH}[ ](?:de[ ])?\\d{4})` +
    `|${START}(?:${either('nacido el|nacida el|né le|née le|geboren am|nato il|nata il|nascido em|nascida em')})[ ]+(\\d{1,2}[./-]\\d{1,2}[./-]\\d{2,4}|\\d{1,2}\\.?[ ](?:de[ ])?${MONTH}[ ](?:de[ ])?\\d{4})`,
  'dg',
);
