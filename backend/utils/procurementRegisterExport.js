function fmtDate(d) {
  if (!d) return "";
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return "";
  return dt.toISOString().slice(0, 10);
}

function userLabel(user) {
  if (!user) return "";
  if (typeof user === "string") return user;
  const name = `${user.firstName || ""} ${user.lastName || ""}`.trim();
  return name || user.email || "";
}

function priceCurrency(doc) {
  if (doc?.purchaseType === "local") return "PKR";
  const currency = String(doc?.currency || "").trim().toUpperCase();
  return currency || "PKR";
}

function typeLabel(purchaseType) {
  return purchaseType === "local" ? "Local" : "Import";
}

function supplierName(supplier) {
  if (!supplier) return "";
  if (typeof supplier === "string") return supplier;
  return supplier.name || supplier.companyName || supplier.supplierCode || "";
}

function linesOf(doc) {
  return Array.isArray(doc?.items) ? doc.items : [];
}

function blankIfEmpty(rows, blank) {
  return rows.length ? rows : [blank];
}

function requisitionLineRows(docs = []) {
  const rows = [];
  for (const doc of docs) {
    const currency = priceCurrency(doc);
    const header = {
      "PR #": doc.requisitionNumber || "",
      Created: fmtDate(doc.createdAt),
      Submitted: fmtDate(doc.submittedAt),
      Subject: doc.subject || "",
      Departments: doc.title || "",
      Location: doc.location || "",
      Type: typeLabel(doc.purchaseType),
      Status: doc.status || "",
      "Procure from": doc.procureFrom === "lahore" ? "Lahore" : doc.procureFrom === "karachi" ? "Karachi" : "",
      Requester: userLabel(doc.requestedBy),
      "PO #": doc.poNumber || "",
      Currency: currency,
      "PR total": Number(doc.total) || 0,
    };
    const items = linesOf(doc);
    if (!items.length) {
      rows.push({
        ...header,
        Item: "",
        "Item code": "",
        Description: "",
        Department: "",
        Qty: "",
        Unit: "",
        "Unit price": "",
        "Line total": "",
        "Line purchase": "",
      });
      continue;
    }
    for (const line of items) {
      const qty = Number(line.quantity) || 0;
      const unitPrice = Number(line.unitPrice) || 0;
      const lineTotal = Number(line.lineTotal) > 0 ? Number(line.lineTotal) : Math.round(qty * unitPrice * 100) / 100;
      rows.push({
        ...header,
        Item: line.itemName || "",
        "Item code": line.itemCode || "",
        Description: line.description || "",
        Department: line.department || "",
        Qty: qty,
        Unit: line.unit || "",
        "Unit price": unitPrice,
        "Line total": lineTotal,
        "Line purchase": line.lineFulfillmentLabel || "",
      });
    }
  }
  return blankIfEmpty(rows, {
    "PR #": "",
    Created: "",
    Submitted: "",
    Subject: "",
    Departments: "",
    Location: "",
    Type: "",
    Status: "",
    "Procure from": "",
    Requester: "",
    "PO #": "",
    Currency: "",
    "PR total": "",
    Item: "",
    "Item code": "",
    Description: "",
    Department: "",
    Qty: "",
    Unit: "",
    "Unit price": "",
    "Line total": "",
    "Line purchase": "",
  });
}

function purchaseOrderLineRows(docs = []) {
  const rows = [];
  for (const doc of docs) {
    const currency = priceCurrency(doc);
    const prNumber =
      doc.requisition && typeof doc.requisition === "object" ? doc.requisition.requisitionNumber || "" : doc.prNumber || "";
    const header = {
      "PO #": doc.poNumber || "",
      "PO date": fmtDate(doc.documentDate || doc.createdAt),
      "PR #": prNumber,
      Type: typeLabel(doc.purchaseType),
      Supplier: supplierName(doc.supplier),
      Status: doc.status || "",
      "Created by": userLabel(doc.createdBy),
      Currency: currency,
      "PO total": Number(doc.total) || 0,
    };
    const items = linesOf(doc);
    if (!items.length) {
      rows.push({
        ...header,
        Item: "",
        "Item code": "",
        Description: "",
        Qty: "",
        Unit: "",
        "Unit price": "",
        "Line total": "",
        "Qty received": "",
      });
      continue;
    }
    for (const line of items) {
      const qty = Number(line.quantity) || 0;
      const unitPrice = Number(line.unitPrice) || 0;
      const lineTotal = Number(line.lineTotal) > 0 ? Number(line.lineTotal) : Math.round(qty * unitPrice * 100) / 100;
      rows.push({
        ...header,
        Item: line.itemName || line.description || "",
        "Item code": line.itemCode || "",
        Description: line.description || "",
        Qty: qty,
        Unit: line.unit || "",
        "Unit price": unitPrice,
        "Line total": lineTotal,
        "Qty received": Number(line.receivedQuantity) || 0,
      });
    }
  }
  return blankIfEmpty(rows, {
    "PO #": "",
    "PO date": "",
    "PR #": "",
    Type: "",
    Supplier: "",
    Status: "",
    "Created by": "",
    Currency: "",
    "PO total": "",
    Item: "",
    "Item code": "",
    Description: "",
    Qty: "",
    Unit: "",
    "Unit price": "",
    "Line total": "",
    "Qty received": "",
  });
}

function supplierInvoiceLineRows(docs = []) {
  const rows = [];
  for (const doc of docs) {
    const currency = priceCurrency(doc);
    const po =
      doc.purchaseOrder && typeof doc.purchaseOrder === "object" ? doc.purchaseOrder.poNumber || "" : "";
    const header = {
      "Invoice #": doc.invoiceNumber || "",
      "Supplier invoice #": doc.supplierInvoiceNo || "",
      "Invoice date": fmtDate(doc.invoiceDate),
      "PO #": po,
      Supplier: supplierName(doc.supplier),
      Type: typeLabel(doc.purchaseType),
      Status: doc.status || "",
      Match: doc.matchStatus || "",
      Currency: currency,
      "Invoice total": Number(doc.total) || 0,
    };
    const items = linesOf(doc);
    if (!items.length) {
      rows.push({
        ...header,
        Item: "",
        "Item code": "",
        Description: "",
        Qty: "",
        "Unit price": "",
        "Line total": Number(doc.total) || 0,
      });
      continue;
    }
    for (const line of items) {
      const qty = Number(line.quantity) || 0;
      const unitPrice = Number(line.unitPrice) || 0;
      const lineTotal = Number(line.lineTotal) > 0 ? Number(line.lineTotal) : Math.round(qty * unitPrice * 100) / 100;
      rows.push({
        ...header,
        Item: line.itemName || line.description || "",
        "Item code": line.itemCode || "",
        Description: line.description || "",
        Qty: qty,
        "Unit price": unitPrice,
        "Line total": lineTotal,
      });
    }
  }
  return blankIfEmpty(rows, {
    "Invoice #": "",
    "Supplier invoice #": "",
    "Invoice date": "",
    "PO #": "",
    Supplier: "",
    Type: "",
    Status: "",
    Match: "",
    Currency: "",
    "Invoice total": "",
    Item: "",
    "Item code": "",
    Description: "",
    Qty: "",
    "Unit price": "",
    "Line total": "",
  });
}

function isLocalSupplier(supplier) {
  const country = String(supplier?.country || "").toLowerCase().trim();
  return country.includes("pakistan") || country === "pk";
}

function supplierMatchesSearch(supplier, search) {
  const q = String(search || "").trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    supplier.supplierCode,
    supplier.name,
    supplier.companyName,
    supplier.contactName,
    supplier.email,
    supplier.mobile,
    supplier.phone,
    supplier.city,
    supplier.country,
    supplier.countryCode,
    supplier.phoneDialCode,
  ]
    .map((v) => String(v || "").toLowerCase())
    .join(" ");
  return haystack.includes(q);
}

function supplierRows(docs = [], section) {
  const rows = docs
    .filter((supplier) => {
      if (section === "local") return isLocalSupplier(supplier);
      if (section === "import") return !isLocalSupplier(supplier);
      return true;
    })
    .map((supplier) => ({
      Code: supplier.supplierCode || "",
      Name: supplier.name || "",
      Company: supplier.companyName || "",
      Contact: supplier.contactName || "",
      Email: supplier.email || "",
      Mobile: supplier.mobile || "",
      Phone: supplier.phone || "",
      City: supplier.city || "",
      Country: supplier.country || "",
      Currency: section === "local" ? "PKR" : String(supplier.defaultCurrency || "").trim().toUpperCase() || "PKR",
      "Payment terms": supplier.paymentTerms || "",
      "Lead time days": Number(supplier.leadTimeDays) || 0,
      "Inco term": supplier.incoTerm || "",
      NTN: supplier.taxId || "",
      STRN: supplier.strn || "",
      SRB: supplier.srb || "",
      Status: supplier.status || "",
      Notes: supplier.notes || "",
    }));
  return blankIfEmpty(rows, {
    Code: "",
    Name: "",
    Company: "",
    Contact: "",
    Email: "",
    Mobile: "",
    Phone: "",
    City: "",
    Country: "",
    Currency: "",
    "Payment terms": "",
    "Lead time days": "",
    "Inco term": "",
    NTN: "",
    STRN: "",
    SRB: "",
    Status: "",
    Notes: "",
  });
}

function prMatchesSearch(row, search) {
  const tokens = String(search || "")
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return true;
  const haystack = [
    row.requisitionNumber,
    row.subject,
    row.notes,
    row.title,
    row.location,
    userLabel(row.requestedBy),
    ...(linesOf(row).flatMap((item) => [item.itemName, item.itemCode, item.description, item.department])),
  ]
    .map((part) => String(part || "").trim().toLowerCase())
    .filter(Boolean)
    .join(" ");
  return tokens.every((token) => haystack.includes(token));
}

module.exports = {
  requisitionLineRows,
  purchaseOrderLineRows,
  supplierInvoiceLineRows,
  supplierRows,
  supplierMatchesSearch,
  prMatchesSearch,
};
