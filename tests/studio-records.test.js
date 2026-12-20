import assert from "node:assert/strict";
import { test } from "node:test";
import { dayPlan, insights, matchingContact, messageIssue, notifications } from "../src/studio-records.js";
import { rupiahWords } from "../shared/invoice-withholding.js";

const today = "2026-12-01";
const appointment = { id:"1", name:"TEST A", date:"2026-12-09", time:"10:00", duration:120, status:"confirmed",
  price:500000, service_name:"TEST Makeup", phone:"08123456789" };
const invoice = { id:"i", booking_id:"1", amount:550000, paid:100000, due:"2026-12-02", date:today };
const data = { today, now:"12:00", invoices:[invoice], bookings:[appointment], expenses:[{ date:today,amount:20000 }],
  payments:[{ date:today,amount:100000 }] };

test("issued fees, withheld tax, PPN and dated refunds do not inflate cash flow", () => {
  const report = insights({...data, refunds:[{date:today,amount:10000}],
    invoices:[{ date:today,amount:3255000,paid:100000,due:"2026-10-15",collaboration:{
      items:[{amount:3000000}],tax:{ppn:330000},pph21:"gross",deduction:{amount:75000},
    }}]},today,today);
  assert.deepEqual([report.brand,report.pph,report.ppn,report.net],[3000000,75000,330000,70000]);
  assert.equal(report.billedMargin,2980000);
  assert.deepEqual(report.aging,[0,0,3155000,0]);
  assert.equal(rupiahWords(3255000),"Tiga juta dua ratus lima puluh lima ribu rupiah");
  assert.equal(rupiahWords(1111),"Seribu seratus sebelas rupiah");
});

test("expected collections exclude prior payments, pending requests and cancelled appointments", () => {
  const report = insights({
    ...data, bookings:[appointment, { ...appointment,id:"2",status:"pending" }, { ...appointment,id:"3",status:"cancelled" }],
    invoices:[invoice, { ...invoice,id:"j",booking_id:"3",booking_status:"cancelled" }],
  },today,"2026-12-31");
  assert.equal(report.net,80000);
  assert.equal(report.forecast,450000);
  assert.equal(report.outstanding,450000);
  assert.equal(report.jobs,1);
  assert.equal(report.requests,3);
  assert.equal(report.average,550000);
  assert.equal(insights(data,today,today).forecast,0);
});

test("matching contacts suggest a profile without merging history or counting repeat visits", () => {
  const client = { phone:"+62 812 345 6789", bookings:["2"] };
  const old = { ...appointment,id:"2",date:"2026-11-01",status:"completed" };
  const rows = { ...data,bookings:[old,appointment],tools:{ clients:{ value:[client] } } };
  assert.ok(matchingContact(client,appointment));
  assert.equal(insights(rows,today,"2026-12-31").clients,0);
  client.bookings.push("1");
  assert.equal(insights(rows,today,"2026-12-31").returning,1);
});

test("preparation and travel flag tight gaps without treating pending requests as blocked time", () => {
  const earlier = { ...appointment,id:"2",time:"07:30" };
  const plan = () => dayPlan({ ...data,bookings:[appointment,earlier] },appointment.date);
  assert.equal(plan()[1].short,true);
  earlier.status = "pending";
  assert.equal(plan()[1].short,false);
  assert.equal(plan()[1].prep,540);
});

test("messages respect confirmation, invoice payment and H-7 boundaries", () => {
  assert.ok(messageIssue("confirmation",{ ...appointment,status:"pending" },invoice,today));
  assert.equal(messageIssue("deposit",appointment,invoice,today),"");
  assert.ok(messageIssue("deposit",appointment,invoice,"2026-12-02"));
  assert.ok(messageIssue("balance",appointment,{ ...invoice, paid:invoice.amount },today));
  assert.equal(messageIssue("tomorrow",appointment,invoice,"2026-12-08"),"");
  assert.ok(messageIssue("tomorrow",appointment,invoice,today));
  assert.ok(notifications(data).some(a => a.invoice === invoice.id));
});
