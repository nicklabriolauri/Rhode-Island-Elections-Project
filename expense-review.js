(() => {
    function buildExpenseReview(profile, entries, escapeHtml, formatCurrency) {
      const options = [...entries.values()].map(({filing, row}) =>
        `<option value="${escapeHtml(row.id)}">${escapeHtml([filing.title, row.date, row.payee || "No payee listed", formatCurrency(row.amount), row.page ? "p. " + row.page : ""].filter(Boolean).join(" · "))}</option>`
      ).join("");
      return `<div id="expense-review"><button type="button" class="finance-card-link" data-expense-flag="">${profile.slug === "rafael-peguero" ? "Review an entry from any filing" : "Review an expense from this filing"}</button></div>
        <dialog id="expenseReviewDialog" aria-labelledby="expenseReviewTitle">
        <button type="button" class="expense-flag" id="expenseReviewClose" aria-label="Close expense review" style="float:right">×</button>
        <div class="section-label">Community review</div><h3 id="expenseReviewTitle">Flag an expense for review</h3>
        <p>Choose an expense and tell RIEP what to check. Your report goes to RIEP for private review.</p>
        <form id="expenseReviewForm" style="display:grid;gap:12px;max-width:680px">
          <label for="expenseReviewEntry">Filing and expense entry</label>
          <select id="expenseReviewEntry" required style="width:100%;padding:10px;font:inherit"><option value="">Select an expense</option>${options}</select>
          <p id="expenseReviewSource" hidden></p>
          <label for="expenseReviewReason">Reason for flagging</label>
          <select id="expenseReviewReason" required style="padding:10px;font:inherit"><option value="">Select a reason</option><option>Address or name issue</option><option>Possible duplicate</option><option>Unclear purpose</option><option>Possible campaign finance rule issue</option><option>Other</option></select>
          <label for="expenseReviewNote">What should RIEP check?</label>
          <textarea id="expenseReviewNote" required maxlength="1000" rows="3" style="width:100%;padding:10px;font:inherit"></textarea>
          <p>Preview your report before sending it privately to RIEP.</p>
          <button type="submit" class="finance-card-link primary" style="width:max-content">Preview report</button>
          <pre id="expenseReviewPreview" tabindex="0" role="status" hidden style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>
        <label for="expenseReviewReply">Email for follow-up (optional)</label>
          <input id="expenseReviewReply" type="email" autocomplete="email" style="width:100%;padding:10px;font:inherit">
          <div id="expenseReviewActions" hidden>
            <button type="button" class="finance-card-link primary" id="expenseReviewSend">Submit to RIEP</button>
          </div>
          <p id="expenseReviewStatus" role="status"></p>
        </form></dialog>`;
    }

    function bindExpenseReview(profile, entries, formatCurrency) {
      const committee = [profile.candidate_name, profile.committee_key].filter(Boolean).join(" · ");
      const profileLink = location.href;
      function sourceHref(filing, row) {
        if (!filing.url) return "";
        try {
          const url = new URL(filing.url, location.origin);
          if (!["https:", "http:"].includes(url.protocol)) return "";
          if (row.page && /\.pdf$/i.test(url.pathname)) url.hash = "page=" + row.page;
          return url.href;
        } catch { return ""; }
      }
      const form = document.getElementById("expenseReviewForm");
      const entry = document.getElementById("expenseReviewEntry");
      const source = document.getElementById("expenseReviewSource");
      const preview = document.getElementById("expenseReviewPreview");
      const reply = document.getElementById("expenseReviewReply");
      const actions = document.getElementById("expenseReviewActions");
      const send = document.getElementById("expenseReviewSend");
      const status = document.getElementById("expenseReviewStatus");
      const dialog = document.getElementById("expenseReviewDialog");
      const close = document.getElementById("expenseReviewClose");
      for (const button of document.querySelectorAll("#financeApp [data-expense-flag]")) {
        button.addEventListener("click", () => {
          form.reset();
          entry.value = button.dataset.expenseFlag;
          entry.dispatchEvent(new Event("input", {bubbles: true}));
          entry.dispatchEvent(new Event("change"));
          dialog.showModal();
          (entry.value ? document.getElementById("expenseReviewReason") : entry).focus();
        });
      }
      close.addEventListener("click", () => dialog.close());
      dialog.addEventListener("cancel", event => { if (send.disabled) event.preventDefault(); });
      form.addEventListener("input", () => {
        preview.hidden = true;
        actions.hidden = true;
        status.textContent = "";
      });
      entry.addEventListener("change", () => {
        source.replaceChildren();
        const selected = entries.get(entry.value);
        source.hidden = !selected;
        if (!selected) return;
        const {filing, row} = selected;
        source.append([row.purpose, row.category].filter(Boolean).join(" · "));
        const href = sourceHref(filing, row);
        if (!href) return;
        const link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener";
        link.textContent = row.page && /#page=/.test(href) ? "Open source PDF, page " + row.page : "Open filing source";
        source.append(" · ", link);
      });
      form.addEventListener("submit", event => {
        event.preventDefault();
        const selected = entries.get(entry.value);
        const note = document.getElementById("expenseReviewNote").value.trim();
        if (!selected) return;
        if (!note) {
          status.textContent = "Add a note about what RIEP should check.";
          return;
        }
        const {filing, row} = selected;
        preview.textContent = [
          committee, filing.title,
          [row.date, row.payee || "No payee listed", formatCurrency(row.amount), row.kind, row.category].join(" · "),
          "Purpose as filed: " + (row.purpose || "Blank"),
          "Row reference: " + row.id,
          "Source: " + (sourceHref(filing, row) || "No filing link available"),
          "RIEP profile: " + profileLink,
          "Reason: " + document.getElementById("expenseReviewReason").value,
          "Question: " + note
        ].join("\n");
        preview.hidden = false;
        actions.hidden = false;
        preview.focus();
      });
      send.addEventListener("click", async () => {
        if (actions.hidden || send.disabled || !form.reportValidity()) return;
        const selected = entries.get(entry.value);
        if (!selected) return;
        const {filing, row} = selected;
        const body = new FormData();
        body.set("_subject", "RIEP expense review · " + profile.candidate_name);
        body.set("committee", committee);
        body.set("filing", filing.title);
        body.set("row_reference", row.id);
        body.set("source", sourceHref(filing, row));
        body.set("riep_profile", profileLink);
        body.set("reason", document.getElementById("expenseReviewReason").value);
        body.set("date", row.date);
        body.set("payee", row.payee || "No payee listed");
        body.set("amount", formatCurrency(row.amount));
        body.set("entry_type", row.kind);
        body.set("category", row.category);
        body.set("purpose", row.purpose || "Blank");
        body.set("message", document.getElementById("expenseReviewNote").value.trim());
        if (reply.value.trim()) body.set("email", reply.value.trim());

        const controls = [...form.querySelectorAll("input, select, textarea, button")];
        controls.forEach(control => { control.disabled = true; });
        close.disabled = true;
        status.textContent = "Sending your report…";
        try {
          const response = await fetch("https://formspree.io/f/mqpbwgbp", {
            method: "POST",
            headers: {Accept: "application/json"},
            body
          });
          if (!response.ok) throw new Error("Report submission failed");
          form.reset();
          source.replaceChildren();
          source.hidden = true;
          preview.hidden = true;
          actions.hidden = true;
          status.textContent = "Report sent to RIEP. Thank you.";
        } catch {
          status.textContent = "RIEP could not confirm submission. Your report is still here. Please try again.";
        } finally {
          controls.forEach(control => { control.disabled = false; });
          close.disabled = false;
        }
      });
    }

  window.riepExpenseReview = {build: buildExpenseReview, bind: bindExpenseReview};
})();
