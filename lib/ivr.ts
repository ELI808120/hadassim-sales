// Yemot (ימות המשיח) API-extension (webhook) response builders.
// Protocol: on every call action Yemot sends an HTTP request with ApiCallId,
// ApiPhone, ApiDID, ApiExtension and the values collected so far (val_1...).
// The response body is a plain-text command string.

/** Yemot TTS rejects these characters in text messages: . - " ' & | */
export function tts(text: string): string {
  return text.replace(/[.\-"'&|]/g, "").replace(/\s+/g, " ").trim();
}

export type TapOpts = {
  valName: string;
  minDigits?: number;
  maxDigits?: number;
  secWait?: number;
  playback?: string;
  digitsAllowed?: Array<string | number>;
};

/** read=t-<msg>=<val>,no,<max>,<min>,<wait>,<playback>,no,no,,<digits>,,,None, */
export function tapRead(message: string, o: TapOpts): string {
  const ops = [
    o.valName,
    "no",
    o.maxDigits ?? "",
    o.minDigits ?? 1,
    o.secWait ?? 7,
    o.playback ?? "No",
    "no",
    "no",
    "",
    o.digitsAllowed ? o.digitsAllowed.join(".") : "",
    "",
    "",
    "None",
    "",
  ];
  return `read=t-${tts(message)}=${ops.join(",")}`;
}

export function sayText(message: string): string {
  return `id_list_message=t-${tts(message)}`;
}

export function sayAndHangup(message: string): string {
  return `${sayText(message)}&go_to_folder=hangup`;
}
