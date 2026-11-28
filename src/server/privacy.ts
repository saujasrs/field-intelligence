import { AppError } from "./errors";

const labelledPatientIdentifier = /\b(?:patient(?:'s)?\s+(?:full\s+)?name|patient\s+(?:id|number|phone|address)|medical record (?:no\.?|number)|mrn|aadhaar(?:\s+number)?)\s*(?:[:=#]|\bis\b)\s*\S/iu;
const indicIdentifier = /(?:मरीज़ का नाम|मरीज का नाम|रोगी का नाम|आधार नंबर|ರೋಗಿಯ ಹೆಸರು|ಆಧಾರ್ ಸಂಖ್ಯೆ)\s*[:=]\s*\S/u;

export function screenRecap(text: string) {
  if (labelledPatientIdentifier.test(text) || indicIdentifier.test(text)) {
    throw new AppError("This recap appears to contain a patient identifier. Remove it from the transcript and retry.", 422, "patient_identifier");
  }
}
