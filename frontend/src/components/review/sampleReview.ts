import type { ReadField, ReadFields, ReviewBill, ReviewView } from "@/lib/bills";

// The Review page in sample mode (GSTMatch-design/Review.dc.html): three
// made-up bills, each with an unclear invoice number. Nothing is sent anywhere.

export type SamplePaper = {
  address: string;
  item: string;
  qty: string;
  taxable: string;
  half: string;
  total: string;
  invoiceSeen: string;
  date: string;
};

export type ShownBill = ReviewBill & { paper?: SamplePaper };

const high = (value: string | null): ReadField => ({ value, seen: value, confidence: "high", reason: null });

const fields = (bill: {
  supplier: string;
  gstin: string;
  invoiceSeen: string;
  invoiceRead: string;
  date: string;
  taxable: string;
  half: string;
  total: string;
  hint: string;
}): ReadFields => ({
  supplierName: high(bill.supplier),
  supplierGstin: high(bill.gstin),
  invoiceNo: { value: bill.invoiceRead, seen: bill.invoiceSeen, confidence: "low", reason: bill.hint },
  invoiceDate: high(bill.date),
  taxableValue: high(bill.taxable),
  igst: high("0.00"),
  cgst: high(bill.half),
  sgst: high(bill.half),
  cess: high("0.00"),
  total: high(bill.total),
  placeOfSupply: high("Tamil Nadu"),
});

const RAW = [
  {
    id: "sample-bill-1",
    file: "IMG_2026_1108_bill.jpg",
    supplier: "KL Cement Agencies",
    gstin: "33AAECK4521D1Z7",
    invoiceSeen: "KLC/1l8/26",
    invoiceRead: "KLC/118/26",
    date: "2026-11-08",
    item: "OPC 53 grade cement",
    qty: "100",
    taxable: "50000.00",
    half: "4500.00",
    total: "59000.00",
    hint: "The invoice number looks smudged: “1l8” could be 118. Please confirm.",
  },
  {
    id: "sample-bill-2",
    file: "Sakthi_Nov_scan.pdf",
    supplier: "Sakthi Pipes",
    gstin: "33AAFCS7788E1Z1",
    invoiceSeen: "SP-2O26-044",
    invoiceRead: "SP-2026-044",
    date: "2026-11-11",
    item: "PVC pipe 4 inch",
    qty: "40",
    taxable: "22000.00",
    half: "1980.00",
    total: "25960.00",
    hint: "The letter “O” may be a zero in the invoice number.",
  },
  {
    id: "sample-bill-3",
    file: "raja_tiles.jpg",
    supplier: "Raja Tiles",
    gstin: "33AAKFR1290F1Z4",
    invoiceSeen: "RT/88?",
    invoiceRead: "RT/882",
    date: "2026-10-28",
    item: "Vitrified tiles",
    qty: "60",
    taxable: "36000.00",
    half: "3240.00",
    total: "42480.00",
    hint: "The last digit of the invoice number is cut off in the photo.",
  },
];

const inr = (value: string) => Number(value).toLocaleString("en-IN", { minimumFractionDigits: 2 });

export const SAMPLE_REVIEW: ReviewView & { bills: ShownBill[] } = {
  period: {
    id: "sample",
    month: "2026-11",
    monthLabel: "November 2026",
    status: "draft",
    client: { id: "sample-client", name: "Sri Murugan Hardware", gstin: "33AABCS1429B1ZB" },
  },
  bills: RAW.map((bill) => ({
    id: bill.id,
    name: bill.file,
    status: "review",
    autoChecked: false,
    confirmed: false,
    fields: fields(bill),
    error: null,
    hasFile: true,
    mimeType: null,
    pages: 1,
    fileExpiresAt: null,
    uploadedAt: "2026-12-02T09:40:00.000Z",
    paper: {
      address: "No. 14, Town Hall Road, Madurai",
      item: bill.item,
      qty: bill.qty,
      taxable: inr(bill.taxable),
      half: inr(bill.half),
      total: inr(bill.total),
      invoiceSeen: bill.invoiceSeen,
      date: bill.date.split("-").reverse().join("-"),
    },
  })),
  counts: { reading: 0, review: 3, unreadable: 0, saved: 0, autoChecked: 0 },
};
