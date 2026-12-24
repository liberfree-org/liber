/* The giver's gift page (/gift/?c=<code>&sent=1, made by worker/gift.js): Copy link, Share, and "Add to calendar".
   The page's data (gift code, link, message, names) is in <script type="application/json" id="gift-data">.
   The calendar reminder is made here on the device (an .ics file, or a Google Calendar link): Bookstream keeps no date
   and sends nothing (Charlie, 12-22: no Bookstream-sent gift email). */
(function () {
  var el = document.getElementById("gift-data");
  if (!el) return;
  var d; try { d = JSON.parse(el.textContent); } catch (e) { return; }
  var c = document.querySelector("[data-copy]");
  if (c) c.onclick = function () {
    var box = document.querySelector(".gift-link input"), say = document.querySelector(".gift-copied"), who = d.to || "your friend";
    var ok = function () { c.textContent = "Copied"; say.textContent = "Now paste it into a text or email to " + who + "."; };
    var old = function () { box.select(); try { if (document.execCommand("copy")) return ok(); } catch (e) {} say.textContent = "Press and hold the link above to copy it."; };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(d.link).then(ok, old); else old();
  };
  var s = document.querySelector("[data-share]");
  if (s && navigator.share) { s.hidden = false; s.onclick = function () { navigator.share({ title: d.subject, text: d.body.replace(/Open your gift here: .*\n$/, ""), url: d.link }).catch(function () {}); }; }

  var when = document.querySelector("input[name=when]");
  if (!when) return;
  var pad = function (n) { return ("0" + n).slice(-2); };
  var ymd = function (x) { return x.getFullYear() + pad(x.getMonth() + 1) + pad(x.getDate()); };
  var t = new Date(); when.min = t.getFullYear() + "-" + pad(t.getMonth() + 1) + "-" + pad(t.getDate()); when.value = when.min;
  var what = "Send the Bookstream gift" + (d.to ? " to " + d.to : "") + ": " + d.title;
  var details = "Send this gift link" + (d.to ? " to " + d.to : "") + ": " + d.link + "\n\nA message you can use:\n\n" + d.body;
  function day() { var p = (when.value || when.min).split("-"), a = new Date(+p[0], +p[1] - 1, +p[2]), b = new Date(a); b.setDate(a.getDate() + 1); return [ymd(a), ymd(b)]; }
  var gcal = document.querySelector("[data-gcal]");
  function setG() { var x = day(); gcal.href = "https://calendar.google.com/calendar/render?action=TEMPLATE&text=" + encodeURIComponent(what) + "&dates=" + x[0] + "/" + x[1] + "&details=" + encodeURIComponent(details); }
  when.addEventListener("change", setG); setG();
  /* iCalendar (RFC 5545) text: escape \ ; , and new lines; fold lines longer than 74 characters. */
  var ical = function (v) { return String(v).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); };
  var fold = function (l) { var out = []; while (l.length > 74) { out.push(l.slice(0, 74)); l = " " + l.slice(74); } out.push(l); return out.join("\r\n"); };
  document.querySelector("[data-ics]").onclick = function () {
    var x = day(), now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
    var lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Bookstream//Gift reminder//EN", "CALSCALE:GREGORIAN", "BEGIN:VEVENT",
      "UID:gift-" + d.code + "-" + x[0] + "@bookstream.global", "DTSTAMP:" + now, "DTSTART;VALUE=DATE:" + x[0], "DTEND;VALUE=DATE:" + x[1],
      "SUMMARY:" + ical(what), "DESCRIPTION:" + ical(details), "URL:" + d.link,
      "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:PT9H", "DESCRIPTION:" + ical(what), "END:VALARM", "END:VEVENT", "END:VCALENDAR"];
    var blob = new Blob([lines.map(fold).join("\r\n") + "\r\n"], { type: "text/calendar;charset=utf-8" });
    var a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "bookstream-gift.ics";
    document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  };
})();
