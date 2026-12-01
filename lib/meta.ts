// Turns Meta lead-form fields (field_data) into contact details and question answers.
type FieldData = { name: string; values: string[] }[];
const STANDARD: Record<string, string> = {
  full_name: "full_name", first_name: "first_name", last_name: "last_name",
  phone_number: "phone", phone: "phone", email: "email",
  post_code: "postcode", zip_code: "postcode", postcode: "postcode", zip: "postcode",
};

/** Split Meta form fields into contact details and custom question answers. */
export function mapMetaFields(fields: FieldData) {
  const out: Record<string, string> = {};
  const answers: { question: string; answer: string }[] = [];
  for (const f of fields) {
    const key = STANDARD[f.name.toLowerCase()];
    const value = (f.values ?? []).join(", ");
    if (key) out[key] = value;
    else answers.push({ question: f.name.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase()).replace(/\?*$/, "?"), answer: value.replace(/_/g, " ") });
  }
  if (out.full_name && !out.first_name) {
    const [first, ...rest] = out.full_name.trim().split(/\s+/);
    out.first_name = first ?? "";
    out.last_name = rest.join(" ");
  }
  return { first_name: out.first_name ?? "", last_name: out.last_name ?? "", phone: out.phone, email: out.email, postcode: out.postcode, answers };
}

