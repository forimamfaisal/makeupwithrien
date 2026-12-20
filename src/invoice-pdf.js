import { PDFDocument, PageSizes, StandardFonts, degrees, rgb } from "pdf-lib";
import { invoicePayment } from "../shared/money-alerts.js";
import { invoiceLines } from "../shared/invoice-lines.js";
import { billingReferences, feeSubtotal, rupiahWords } from "../shared/invoice-withholding.js";
import { dateLabel, money, timezoneLabel } from "./ui-shared.jsx";
import { t as translate } from "./i18n.jsx";

async function artwork(pdf, asset, width, height) {
  const image = new Image();
  image.src = `/brand/${asset}.svg`;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d").drawImage(image, 0, 0, width, height);
  return pdf.embedPng(canvas.toDataURL());
}

export async function downloadInvoice(i, s, today, doc) {
  const pdf = await PDFDocument.create();
  const t = value => translate(value,doc.language);
  const collab = i.collaboration;
  const tax = collab?.tax;
  const references = collab ? billingReferences(collab) : [];
  const [body, bold, logo, silk] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaBold),
    /^@?byriendiaa$/i.test(s.businessName) ? artwork(pdf, "wordmark-dark", 800, 198) : null,
    collab ? null : artwork(pdf, "invoice-silk", 1200, 360).catch(() => null),
    document.fonts.load('36px "Editorial New"').catch(() => []),
  ]);
  const title = t(doc.title);
  pdf.setTitle(`${title} ${doc.ref}`);
  pdf.setAuthor(s.businessName);
  const ink = rgb(.20,.12,.17), accent = rgb(.43,.19,.30), muted = rgb(.40,.29,.34);
  const line = rgb(.86,.78,.79), copper = rgb(.71,.45,.38);
  const tint = collab ? rgb(.965,.96,.96) : rgb(.99,.94,.93);
  const [width, height] = PageSizes.A4;
  const edge = 46, right = width - edge, span = right - edge;
  const cash = n => money(n,s.currency);
  const date = d => dateLabel(d,{ year:"numeric" },{ id:"id-ID", en:"en-GB" }[doc.language]);
  let page, y;
  const graphics = [];
  const supported = new Set(body.getCharacterSet());
  const basic = value => Array.from(value).every(c => supported.has(c.codePointAt(0)));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const measure = (value, size, font = body) => {
    if (font && basic(value)) return font.widthOfTextAtSize(value,size);
    context.font = font ? `${size}px "Neue Montreal", sans-serif` : `${size}px "Editorial New", serif`;
    return context.measureText(value).width;
  };
  // Keep financial data selectable. Use the browser's fonts for editorial titles and non-WinAnsi names.
  function text(value, x, top, size = 11, color = ink, font = body) {
    const baseline = height - top;
    if (font && basic(value)) {
      page.drawText(value, { x, y:baseline, size, font, color });
      return;
    }
    const target = page;
    const w = Math.ceil(measure(value, size, font) + 6);
    const typeface = context.font;
    canvas.width = w * 3;
    canvas.height = Math.ceil(size * 6);
    context.scale(3,3);
    context.font = typeface;
    context.fillStyle = `rgb(${color.red*255},${color.green*255},${color.blue*255})`;
    context.fillText(value,3,size * 1.4);
    graphics.push(pdf.embedPng(canvas.toDataURL()).then(image =>
      target.drawImage(image,{x:x-3,y:baseline-size*.6,width:w,height:size*2})));
  }
  const end = (value, top, size = 11, color = ink, font = body, x = right) =>
    text(value, x - measure(value,size,font), top, size, color, font);
  const label = (key, x, top) => text(t(key).toUpperCase(), x, top, 8.5, muted, bold);
  const fit = (value, max, size, font = body) => Math.min(size, size * max / measure(value,size,font));
  function rule(top, color = line, start = edge, stop = right) {
    page.drawLine({start:{x:start,y:height-top},end:{x:stop,y:height-top},thickness:.7,color});
  }
  function newPage(first = false) {
    page = pdf.addPage(PageSizes.A4);
    page.drawRectangle({width,height,color:rgb(1,1,1)});
    if (first && silk) page.drawImage(silk, {x:0, y:height-176, width, height:176});
    const markWidth = first ? 128 : 90;
    if (logo) page.drawImage(logo,{x:edge,y:height-38-markWidth/4,width:markWidth,height:markWidth/4});
    else text(s.businessName,edge,56,fit(s.businessName,220,17,bold),ink,bold);
    if (first && collab) {
      end(title,58,fit(title,265,24,bold),ink,bold);
      end(doc.ref,78,10,accent,bold);
      text(`${t(doc.payment ? "Payment date" : "Issued")}  ·  ${date(doc.payment?.date || i.date)}`,edge,85,10,muted);
      y = 102;
    } else if (first) {
      text(title,edge,129,fit(title,322,39,null),accent,null);
      end(doc.ref,109,11,ink,bold);
      const stamp = doc.payment ? "Payment date" : doc.confirmation ? "Invoice date" : "Issued";
      end(`${t(stamp)}  ·  ${date(doc.payment?.date || i.date)}`,129,10,muted);
      y = 152;
    } else {
      end(`${title}   /   ${doc.ref}`,54,10,accent);
      y = 78;
    }
    rule(y,collab ? accent : copper);
    y += 27;
  }
  function room(space) {
    if (y + space > height - 73) newPage();
  }
  function wrap(value, max, size, font = body) {
    const lines = [];
    for (const paragraph of value.split(/\r?\n/)) {
      let part = "";
      for (const word of paragraph.trim().split(/\s+/)) {
        if (part && measure(`${part} ${word}`,size,font) > max) {
          lines.push(part);
          part = "";
        }
        if (measure(word,size,font) <= max) part += (part ? " " : "") + word;
        else {
          for (const char of word) {
            if (measure(part + char,size,font) > max) {
              lines.push(part);
              part = "";
            }
            part += char;
          }
        }
      }
      if (part) lines.push(part);
    }
    return lines;
  }
  function note(heading, value) {
    const lines = wrap(value,span,10.5);
    if (!lines.length) return;
    room(32 + Math.min(lines.length,4)*15);
    label(heading,edge,y);
    y += 19;
    for (const part of lines) {
      room(15);
      text(part,edge,y,10.5);
      y += 15;
    }
    y += 12;
  }
  function parties(left, other) {
    const gap = 30;
    const column = (span-gap)/2;
    const columns = [left,other].map(([heading,name,...details],index) => {
      const x = edge + index * (column+gap);
      label(heading,x,y);
      return { x, lines: [
        ...wrap(name,column,13,bold).map(value => ({ value, emphasis:true })),
        ...wrap(details.filter(Boolean).join("\n"),column,10.5).map(value => ({ value })),
      ] };
    });
    y += 21;
    const rowCount = Math.max(...columns.map(c => c.lines.length));
    for (let n = 0; n < rowCount; n++) {
      room(17);
      for (const {x, lines} of columns) {
        const part = lines[n];
        if (part?.emphasis) text(part.value,x,y,13,ink,bold);
        else if (part) text(part.value,x,y,10.5,muted);
      }
      y += 17;
    }
    y += 12;
  }
  function reference(name, value, issued) {
    const rows = wrap(value,span-210,10);
    room(18 * rows.length);
    label(name,edge,y);
    if (issued) end(date(issued),y,10,muted);
    for (const part of rows) {
      text(part,edge+115,y,10);
      y += 18;
    }
  }
  function highlight(key, value, secondary, detail) {
    room(90);
    page.drawRectangle({x:edge,y:height-y-72,width:span,height:72,color:tint});
    const split = edge + span * .55;
    label(key,edge+16,y+21);
    text(value,edge+16,y+51,fit(value,split-edge-30,22),accent);
    if (detail) {
      label(secondary,split,y+21);
      text(detail,split,y+49,fit(detail,right-split-14,15,bold),ink,bold);
    }
    y += 102;
  }
  const cancelled = i.cancelled_at || i.booking_status === "cancelled";
  const payment = invoicePayment(i,today);
  const time = i.appointment_time && `${i.appointment_time} ${timezoneLabel(s.timezone)}`;
  newPage(true);
  if (collab) {
    parties(["Billed To",i.client,
      tax?.clientNpwp && `NPWP: ${tax.clientNpwp}`,collab.address,collab.contact && `PIC: ${collab.contact}`],
      ["Billed By",collab.issuer || s.businessName,tax?.issuerNpwp && `NPWP: ${tax.issuerNpwp}`,collab.issuerAddress]);
    rule(y-10);
    y += 8;
    if (doc.payment) reference("Invoice",i.id,i.date);
    reference("Collaboration",[collab.brand,collab.campaign].filter(Boolean).join(" / "));
    if (collab.po) reference("PO",collab.po);
    for (const ref of references) reference(...ref);
    y += 4;
  } else {
    const other = doc.confirmation && i.appointment_address ? ["Appointment location",i.appointment_address] :
      i.appointment_date && !doc.confirmation ? ["Appointment",date(i.appointment_date),time,i.appointment_address] :
        ["Issued by",s.businessName];
    parties([doc.payment ? "Received from" : doc.confirmation ? "Client" : "Billed To",i.client,
      doc.ref !== i.id && `${t("Invoice")}: ${i.id}`], other);
  }
  if (doc.payment) {
    if (doc.received === i.amount) highlight("Payment received",cash(doc.payment.amount),"Payment status",t("Paid in full"));
    else highlight("Payment received",cash(doc.payment.amount),"Balance after payment",cash(i.amount-doc.received));
  } else if (cancelled) {
    highlight("Invoice",t("Cancelled"));
  } else if (doc.confirmation) {
    highlight("Confirmed appointment",date(i.appointment_date),"Time",time);
  } else if (i.proof_pending) {
    highlight("Payment",t("Under review"),"Invoice",i.id);
  } else if (!payment.balance) {
    highlight("Invoice",t("Paid in full"),"Payment received",cash(i.paid));
  } else {
    const key = payment.deposit ? "Deposit due now" : payment.deferred ? "Final payment" : collab ? "Total payable" : "Pay now";
    highlight(key,cash(payment.now),payment.deposit ? "Final payment due" : "Due",date(i.due));
  }

  const items = invoiceLines(i);
  const quantity = collab && (collab.quantityLabel || (items.some(item => item.quantity > 1) && "Quantity"));
  const quantityX = right - 138;
  function tableHeader() {
    label("Description",edge,y);
    if (quantity) end(quantity === "Quantity" ? t(quantity) : quantity,y,fit(quantity,110,9,bold),muted,bold,quantityX);
    end(t("Amount").toUpperCase(),y,8.5,muted,bold);
    rule(y+10,accent);
    y += 30;
  }
  room(52);
  tableHeader();
  for (const item of items) {
    const description = item.label ? t(item.description) : item.description;
    const lines = wrap(description,span-(quantity ? 266 : 148),11);
    for (const [index, part] of lines.entries()) {
      if (y + 16 > height - 73) {
        newPage();
        tableHeader();
      }
      text(part,edge,y);
      if (!index) {
        if (quantity) end(String(item.quantity ?? 1),y,11,muted,body,quantityX);
        end(cash(item.amount),y);
      }
      y += 15;
    }
    rule(y-4);
    y += 15;
  }
  const totals = [];
  if (collab?.deduction || tax?.ppn != null) totals.push([t("Subtotal"),feeSubtotal(collab)]);
  if (tax?.ppn != null) totals.push([t("Tax base (DPP)"),tax.dpp],["PPN",tax.ppn]);
  if (collab?.deduction) totals.push([collab.deduction.label,-collab.deduction.amount]);
  totals.push([t(collab && (collab.deduction || tax?.ppn != null) ? "Net payable" : "Total"),i.amount]);
  const received = doc.payment ? doc.received : i.paid;
  if (received) totals.push([t("Payments to date"),received]);
  if (!cancelled && received) totals.push([t("Balance due"),i.amount-received]);
  if (payment.deposit && !doc.payment && !doc.confirmation && !i.proof_pending)
    totals.push([t("Remaining after deposit"),payment.balance-payment.now]);
  room(totals.length*22+42);
  for (const [index,[name,value]] of totals.entries()) {
    const last = index === totals.length-1;
    const font = last ? bold : body;
    const size = last ? 12 : 10.5;
    const lines = wrap(name,span-150,size,font);
    lines.forEach((part,n) => text(part,edge,y+n*15,size,last ? accent : muted,font));
    end(cash(value),y,size,last ? accent : ink,font);
    y += 22 + (lines.length-1)*15;
  }
  y += 11;
  if (collab && s.currency === "IDR" && t("Amount in words") === "Terbilang")
    note("Amount in words",rupiahWords(doc.payment?.amount ?? i.amount));
  if (!cancelled && !doc.payment && !doc.confirmation) {
    if (i.proof_pending) note("Payment",t("Transfer under review. Please do not pay again."));
    else if (payment.balance) {
      if (i.bank_details) note("Payment details",i.bank_details);
      if (collab?.paymentTerms) note("Payment terms",collab.paymentTerms);
    }
    if (i.booking_status === "pending") note("Appointment",t("Appointment awaiting confirmation"));
  } else if (!cancelled && received < i.amount) note("Final payment due",date(i.due));

  if (collab?.signer && !cancelled) {
    const lines = wrap([collab.signer,collab.role].filter(Boolean).join(", "),span,10.5,bold);
    const place = [collab.city,date(doc.payment?.date || i.date)].filter(Boolean).join(", ");
    room(72+lines.length*14);
    end(place,y,fit(place,span,10),muted);
    if (doc.signature) {
      const image = await pdf.embedPng(doc.signature);
      const size = image.scaleToFit(125,40);
      page.drawImage(image,{ x:right-size.width, y:height-y-46, ...size });
    }
    y += 60;
    for (const part of lines) { end(part,y,10.5,ink,bold); y += 14; }
  }
  for (const [index, sheet] of pdf.getPages().entries()) {
    page = sheet;
    const foot = height - 55;
    if (tax?.ppn != null || collab?.taxRefs?.faktur || collab?.taxRefs?.buktiPotong)
      text(t("Not a substitute for an official tax document."),edge,foot-9,8.5,muted);
    if (collab) rule(foot,accent);
    else {
      rule(foot,copper,edge,width/2-9);
      rule(foot,copper,width/2+9,right);
      page.drawSquare({x:width/2,y:height-foot-3,size:4.25,rotate:degrees(45),color:copper});
    }
    const contact = [s.businessName,s.phone].filter(Boolean).join("   /   ");
    text(contact,edge,foot+21,fit(contact,310,9),muted);
    end(`${i.id}    /    ${index+1}  ${t("of")}  ${pdf.getPageCount()}`,foot+21,9,muted);
  }
  await Promise.all(graphics);
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([await pdf.save()], {type:"application/pdf"}));
  link.download = `byriendiaa_${doc.ref}_${i.client.replace(/[^\p{L}\p{N}]+/gu,"-")}.pdf`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
