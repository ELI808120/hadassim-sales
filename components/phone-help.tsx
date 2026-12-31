export const PHONE_NUMBER = "077-229-2731";
export const PHONE_NUMBER_TEL = "tel:+972772292731";

/** Clear phone-ordering instructions shown on the order page and in the admin site. */
export default function PhoneHelp({ compact = false }: { compact?: boolean }) {
  return (
    <div className="card phone-help">
      <div className="card-head">
        <h2>הזמנה בטלפון</h2>
        <a className="btn small" href={PHONE_NUMBER_TEL} dir="ltr">
          {PHONE_NUMBER}
        </a>
      </div>
      <ol className="phone-steps">
        <li>מתקשרים למספר <b>{PHONE_NUMBER}</b>.</li>
        <li>מקישים 1 לרמות א׳, 2 לרמות ג׳, 3 לסנהדריה.</li>
        <li>מקישים את הכמות הרצויה ואז #.</li>
        <li>אין צורך להקליד שם: אפשר להקליט את השם, והמתקשר מזוהה לפי הטלפון.</li>
        {!compact && <li>ההזמנה נרשמת מיד באתר.</li>}
      </ol>
    </div>
  );
}
