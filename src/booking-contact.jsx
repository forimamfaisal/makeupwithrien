import React from "react";
import { FormLayout } from "@astryxdesign/core/FormLayout";
import { TextInput } from "@astryxdesign/core/TextInput";
import reset from "@astryxdesign/core/reset.css?inline";
import "@astryxdesign/core/astryx.css";
import "@astryxdesign/theme-neutral/theme.css";
import { t } from "./i18n.jsx";

const contactReset = `@scope (.booking-contact) { ${reset} }`;

export default function BookingContact({ details, ownerMode, onChange }) {
  return (
    <FormLayout className="booking-contact" data-astryx-theme="neutral">
      <style>{contactReset}</style>
      <TextInput
        label={t(ownerMode ? "Client name" : "Your name")}
        autoComplete="name" enterKeyHint="next" maxLength={100} size="lg" required
        value={details.name} onChange={(name) => onChange("name", name)}
      />
      <TextInput
        label={t("WhatsApp / phone")} type="tel" inputMode="tel" autoComplete="tel"
        enterKeyHint="next" placeholder="+62 812 3456 7890" size="lg" required
        value={details.phone} onChange={(phone) => onChange("phone", phone)}
      />
      <TextInput
        label={t("Email (optional)")} type="email" inputMode="email" autoComplete="email"
        autoCapitalize="none" enterKeyHint="next" size="lg"
        value={details.email} onChange={(email) => onChange("email", email)}
      />
    </FormLayout>
  );
}
