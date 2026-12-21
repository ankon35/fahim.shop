import { SaleRecord, getRemainingDue } from '../types';
import { STORE_CONFIG } from './storeConfig';

export const COMMON_PRINTER_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb', // Standard Printer Service
  '0000ff00-0000-1000-8000-00805f9b34fb', // Common 58mm thermal printer
  '0000fff0-0000-1000-8000-00805f9b34fb', // POS-58 / PT-210
  '0000ffe0-0000-1000-8000-00805f9b34fb', // HM-Soft / BLE Serial
  '0000e781-0000-1000-8000-00805f9b34fb', // Thermal POS UART
  '49535343-fe7d-4ae5-8fa9-9fafd205e455', // Microchip ISSC Transparent
  '6e400001-b5a3-f393-e0a9-e50e24dcca9e', // Nordic UART Service
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
];

interface BluetoothDeviceLike {
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<BluetoothRemoteGATTServerLike>;
    disconnect: () => void;
  };
  addEventListener: (type: string, listener: () => void) => void;
}

interface BluetoothRemoteGATTServerLike {
  getPrimaryService: (service: string) => Promise<BluetoothRemoteGATTServiceLike>;
  getPrimaryServices: () => Promise<BluetoothRemoteGATTServiceLike[]>;
}

interface BluetoothRemoteGATTServiceLike {
  getCharacteristics: () => Promise<BluetoothRemoteGATTCharacteristicLike[]>;
}

interface BluetoothRemoteGATTCharacteristicLike {
  properties: {
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  writeValue: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
}

interface NavigatorBluetoothLike {
  requestDevice: (options: {
    acceptAllDevices: boolean;
    optionalServices: string[];
  }) => Promise<BluetoothDeviceLike>;
}

export interface BluetoothAvailability {
  available: boolean;
  reason?: 'UNSUPPORTED_BROWSER' | 'IFRAME_BLUETOOTH_RESTRICTED' | 'POLICY_BLOCKED';
  message?: string;
}

export interface PrinterConnectionInfo {
  connected: boolean;
  deviceName: string;
}

// Singleton BLE connection state
let connectedDevice: BluetoothDeviceLike | null = null;
let writeCharacteristic: BluetoothRemoteGATTCharacteristicLike | null = null;

const getBluetooth = (): NavigatorBluetoothLike | undefined => {
  if (typeof navigator === 'undefined') return undefined;
  return (navigator as Navigator & { bluetooth?: NavigatorBluetoothLike }).bluetooth;
};

export const getConnectedPrinterInfo = (): PrinterConnectionInfo => {
  const isConnected = Boolean(connectedDevice?.gatt?.connected && writeCharacteristic);
  return {
    connected: isConnected,
    deviceName: isConnected ? connectedDevice?.name || 'BLE 58mm Printer' : '',
  };
};

export const disconnectPrinter = (): void => {
  try {
    if (connectedDevice?.gatt?.connected) {
      connectedDevice.gatt.disconnect();
    }
  } catch {
    // Ignore disconnect errors
  } finally {
    connectedDevice = null;
    writeCharacteristic = null;
  }
};

export const checkBluetoothAvailability = (): BluetoothAvailability => {
  if (typeof window === 'undefined' || !getBluetooth()) {
    return {
      available: false,
      reason: 'UNSUPPORTED_BROWSER',
      message: 'Web Bluetooth is not supported in this browser. Use Chrome/Edge on Desktop or Android, or use USB/System Print.',
    };
  }

  let inIframe = false;
  try {
    inIframe = window.self !== window.top;
  } catch {
    inIframe = true;
  }

  const doc = document as Document & {
    permissionsPolicy?: { allowsFeature?: (feature: string) => boolean };
    featurePolicy?: { allowsFeature?: (feature: string) => boolean };
  };

  let policyAllows = true;
  try {
    if (typeof doc.permissionsPolicy?.allowsFeature === 'function') {
      policyAllows = doc.permissionsPolicy.allowsFeature('bluetooth');
    } else if (typeof doc.featurePolicy?.allowsFeature === 'function') {
      policyAllows = doc.featurePolicy.allowsFeature('bluetooth');
    }
  } catch {
    policyAllows = true;
  }

  if (!policyAllows || inIframe) {
    return {
      available: false,
      reason: 'IFRAME_BLUETOOTH_RESTRICTED',
      message: 'Bluetooth printing is restricted inside an embedded preview frame. Open this app in a new tab or use System Print (USB / OS Paired).',
    };
  }

  return { available: true };
};

const findWritableCharacteristic = async (
  service: BluetoothRemoteGATTServiceLike
): Promise<BluetoothRemoteGATTCharacteristicLike | null> => {
  try {
    const characteristics = await service.getCharacteristics();
    for (const ch of characteristics) {
      if (ch.properties.writeWithoutResponse || ch.properties.write) {
        return ch;
      }
    }
  } catch {
    // Skip unreadable service
  }
  return null;
};

export const connectPrinter = async (): Promise<{ deviceName: string }> => {
  if (connectedDevice?.gatt?.connected && writeCharacteristic) {
    return { deviceName: connectedDevice.name || 'BLE 58mm Printer' };
  }

  const availability = checkBluetoothAvailability();
  if (!availability.available) {
    const error = new Error(availability.message || 'Bluetooth is not available.');
    (error as Error & { code?: string }).code = availability.reason;
    throw error;
  }

  const bt = getBluetooth();
  if (!bt) {
    throw new Error('Web Bluetooth API is unavailable.');
  }

  const device = await bt.requestDevice({
    acceptAllDevices: true,
    optionalServices: COMMON_PRINTER_SERVICES,
  });

  device.addEventListener('gattserverdisconnected', () => {
    connectedDevice = null;
    writeCharacteristic = null;
  });

  if (!device.gatt) {
    throw new Error('Selected device does not expose a GATT server.');
  }

  const server = await device.gatt.connect();
  let foundChar: BluetoothRemoteGATTCharacteristicLike | null = null;

  for (const serviceUuid of COMMON_PRINTER_SERVICES) {
    try {
      const service = await server.getPrimaryService(serviceUuid);
      foundChar = await findWritableCharacteristic(service);
      if (foundChar) break;
    } catch {
      // Try next known UUID
    }
  }

  if (!foundChar) {
    const services = await server.getPrimaryServices();
    for (const service of services) {
      foundChar = await findWritableCharacteristic(service);
      if (foundChar) break;
    }
  }

  if (!foundChar) {
    try {
      device.gatt.disconnect();
    } catch {
      // Ignore
    }
    throw new Error('Connected to device, but no writable printer characteristic was found.');
  }

  connectedDevice = device;
  writeCharacteristic = foundChar;
  return { deviceName: device.name || 'BLE 58mm Printer' };
};

const sanitizeAscii = (input: string): string => {
  const replaced = (input || '')
    .replaceAll(STORE_CONFIG.currencySymbol, STORE_CONFIG.currencyAscii)
    .replaceAll('—', '-')
    .replaceAll('–', '-')
    .replaceAll('×', 'x')
    .replaceAll('•', '-');

  let out = '';
  for (let i = 0; i < replaced.length; i++) {
    const code = replaced.charCodeAt(i);
    if (code >= 0x20 && code <= 0x7e) {
      out += replaced[i];
    } else if (code === 0x0a) {
      out += '\n';
    } else {
      out += ' ';
    }
  }
  return out;
};

const wrapText = (text: string, width = 32): string[] => {
  const clean = sanitizeAscii(text).trim().replace(/\s+/g, ' ');
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if (word.length > width) {
      if (current) {
        lines.push(current);
        current = '';
      }
      for (let i = 0; i < word.length; i += width) {
        lines.push(word.slice(i, i + width));
      }
      continue;
    }
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= width) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
};

const padRow = (left: string, right: string, width = 32): string => {
  const l = sanitizeAscii(left);
  const r = sanitizeAscii(right);
  const space = width - l.length - r.length;
  if (space >= 1) {
    return l + ' '.repeat(space) + r;
  }
  const maxLeft = Math.max(1, width - r.length - 1);
  return `${l.slice(0, maxLeft)} ${r}`;
};

const formatTk = (amount?: number): string =>
  `${STORE_CONFIG.currencyAscii}${Math.round(Number(amount) || 0).toLocaleString('en-US')}`;

export const formatReceiptNumber = (sale: SaleRecord): string => {
  const prefix = sale.saleType === 'installment' ? 'INS' : 'CASH';
  const cleanId = (sale.id || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const tail = cleanId.slice(-6) || String(sale.timestamp || Date.now()).slice(-6);
  return `${prefix}-${tail}`;
};

export const buildPlainTextReceipt = (sale: SaleRecord, cashierName?: string): string => {
  const lines: string[] = [];
  const receiptNo = formatReceiptNumber(sale);
  const isInstallment = sale.saleType === 'installment';
  const paid = Math.round(sale.paidAmount || 0);
  const remaining = Math.round(getRemainingDue(sale));
  const totalQty = sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  lines.push(STORE_CONFIG.name.toUpperCase());
  lines.push(STORE_CONFIG.tagline);
  lines.push(STORE_CONFIG.address);
  lines.push(`Helpline: ${STORE_CONFIG.helpline}`);
  lines.push('--------------------------------');
  lines.push(isInstallment ? 'INSTALLMENT VOUCHER' : 'SALES CASH MEMO');
  lines.push('--------------------------------');
  lines.push(`Receipt #: ${receiptNo}`);
  lines.push(`Date: ${sale.date}`);
  lines.push(`Cashier: ${cashierName || 'Staff'}`);
  lines.push(`Type: ${isInstallment ? 'Installment (EMI)' : 'Handcash'}`);
  lines.push('--------------------------------');
  lines.push(`Customer: ${sale.customerName}`);
  if (sale.customerPhone) lines.push(`Phone: ${sale.customerPhone}`);
  if (isInstallment && sale.installmentDetails?.customerNid) {
    lines.push(`NID: ${sale.installmentDetails.customerNid}`);
  }
  if (isInstallment && sale.installmentDetails?.customerAddress) {
    lines.push(`Address: ${sale.installmentDetails.customerAddress}`);
  }
  if (isInstallment && sale.installmentDetails?.guarantorName) {
    lines.push(`Guarantor: ${sale.installmentDetails.guarantorName}`);
    if (sale.installmentDetails.guarantorPhone) {
      lines.push(`Guarantor Ph: ${sale.installmentDetails.guarantorPhone}`);
    }
  }
  lines.push('--------------------------------');
  lines.push('ITEM / QTY          TOTAL');
  lines.push('--------------------------------');
  sale.items.forEach((item, idx) => {
    lines.push(`${idx + 1}. ${item.productName}${item.brand ? ` (${item.brand})` : ''}`);
    lines.push(`   ${item.quantity} x ${STORE_CONFIG.currencySymbol}${Math.round(item.unitPrice).toLocaleString()} = ${STORE_CONFIG.currencySymbol}${Math.round(item.total).toLocaleString()}`);
  });
  lines.push('================================');
  lines.push(`Total Qty: ${totalQty}`);
  lines.push(`GRAND TOTAL: ${STORE_CONFIG.currencySymbol}${Math.round(sale.totalAmount).toLocaleString()}`);
  lines.push(`Paid Amount: ${STORE_CONFIG.currencySymbol}${paid.toLocaleString()}`);
  if (remaining > 0) {
    lines.push(`${isInstallment ? 'Financed Due' : 'Due Balance'}: ${STORE_CONFIG.currencySymbol}${remaining.toLocaleString()}`);
  } else {
    lines.push('Status: FULLY PAID');
  }

  if (isInstallment && sale.installmentDetails) {
    const inst = sale.installmentDetails;
    lines.push('--------------------------------');
    lines.push('INSTALLMENT SCHEDULE:');
    lines.push(`Down Payment: ${STORE_CONFIG.currencySymbol}${Math.round(inst.downPayment || 0).toLocaleString()}`);
    lines.push(`Financed Amount: ${STORE_CONFIG.currencySymbol}${Math.round(inst.totalFinanced || 0).toLocaleString()}`);
    lines.push(`Tenure: ${inst.durationMonths} Months`);
    lines.push(`Monthly EMI: ${STORE_CONFIG.currencySymbol}${Math.round(inst.monthlyAmount || 0).toLocaleString()}`);
    if (inst.nextDueDate && remaining > 0) {
      lines.push(`Next Due Date: ${inst.nextDueDate}`);
    }
  }

  lines.push('--------------------------------');
  lines.push(`Thank you for shopping at ${STORE_CONFIG.name}!`);
  lines.push('Please keep this receipt for warranty & support.');
  return lines.join('\n');
};

export const buildEscPos58mmData = (sale: SaleRecord, cashierName?: string): Uint8Array => {
  const bytes: number[] = [];

  const pushBytes = (...arr: number[]) => {
    for (const b of arr) bytes.push(b);
  };

  const pushText = (text: string) => {
    const clean = sanitizeAscii(text);
    for (let i = 0; i < clean.length; i++) {
      bytes.push(clean.charCodeAt(i));
    }
  };

  const pushLine = (text = '') => {
    pushText(text);
    bytes.push(0x0a);
  };

  const receiptNo = formatReceiptNumber(sale);
  const isInstallment = sale.saleType === 'installment';
  const paid = Math.round(sale.paidAmount || 0);
  const remaining = Math.round(getRemainingDue(sale));
  const totalQty = sale.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);

  // Init + PC437 code table
  pushBytes(0x1b, 0x40);
  pushBytes(0x1b, 0x74, 0x00);

  // Center align + Double size + Bold Store Name
  pushBytes(0x1b, 0x61, 0x01);
  pushBytes(0x1d, 0x21, 0x11);
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(STORE_CONFIG.name);

  // Reset size & bold
  pushBytes(0x1d, 0x21, 0x00);
  pushBytes(0x1b, 0x45, 0x00);
  pushLine(STORE_CONFIG.tagline);
  for (const line of wrapText(STORE_CONFIG.address, 32)) {
    pushLine(line);
  }
  pushLine(`Helpline: ${STORE_CONFIG.helpline}`);
  pushLine('--------------------------------');

  // Voucher Title (Bold)
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(isInstallment ? 'INSTALLMENT VOUCHER' : 'SALES CASH MEMO');
  pushBytes(0x1b, 0x45, 0x00);
  pushLine('--------------------------------');

  // Left align metadata
  pushBytes(0x1b, 0x61, 0x00);
  pushLine(padRow('Receipt #:', receiptNo));
  pushLine(padRow('Date:', sale.date));
  pushLine(padRow('Cashier:', (cashierName || 'Staff').slice(0, 22)));
  pushLine(padRow('Type:', isInstallment ? 'Installment (EMI)' : 'Handcash'));

  pushLine('--------------------------------');
  for (const line of wrapText(`Customer: ${sale.customerName}`, 32)) {
    pushLine(line);
  }
  if (sale.customerPhone) {
    pushLine(`Phone: ${sale.customerPhone}`);
  }
  if (isInstallment && sale.installmentDetails) {
    if (sale.installmentDetails.customerNid) {
      pushLine(`NID: ${sale.installmentDetails.customerNid}`);
    }
    if (sale.installmentDetails.customerAddress) {
      for (const line of wrapText(`Addr: ${sale.installmentDetails.customerAddress}`, 32)) {
        pushLine(line);
      }
    }
    if (sale.installmentDetails.guarantorName) {
      for (const line of wrapText(`Guarantor: ${sale.installmentDetails.guarantorName}`, 32)) {
        pushLine(line);
      }
    }
    if (sale.installmentDetails.guarantorPhone) {
      pushLine(`Guar. Ph: ${sale.installmentDetails.guarantorPhone}`);
    }
  }

  // Items section (NO buying price, NO cost, NO profit)
  pushLine('--------------------------------');
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(padRow('ITEM / QTY', 'TOTAL (Tk)'));
  pushBytes(0x1b, 0x45, 0x00);
  pushLine('--------------------------------');

  sale.items.forEach((item, idx) => {
    const title = `${idx + 1}. ${item.productName}${item.brand ? ` (${item.brand})` : ''}`;
    for (const line of wrapText(title, 32)) {
      pushLine(line);
    }
    const qtyPrice = `  ${item.quantity} x ${Math.round(item.unitPrice).toLocaleString('en-US')}`;
    const lineTotal = Math.round(item.total).toLocaleString('en-US');
    pushLine(padRow(qtyPrice, lineTotal));
  });

  // Totals
  pushLine('================================');
  pushLine(padRow('Total Items:', `${sale.items.length} (${totalQty} qty)`));
  pushBytes(0x1b, 0x45, 0x01);
  pushLine(padRow('GRAND TOTAL:', formatTk(sale.totalAmount)));
  pushBytes(0x1b, 0x45, 0x00);
  pushLine(padRow('Paid Amount:', formatTk(paid)));
  if (remaining > 0) {
    pushBytes(0x1b, 0x45, 0x01);
    pushLine(padRow(isInstallment ? 'Financed Due:' : 'Due Balance:', formatTk(remaining)));
    pushBytes(0x1b, 0x45, 0x00);
  } else {
    pushBytes(0x1b, 0x45, 0x01);
    pushLine(padRow('Status:', 'FULLY PAID'));
    pushBytes(0x1b, 0x45, 0x00);
  }

  // Installment Schedule Block
  if (isInstallment && sale.installmentDetails) {
    const inst = sale.installmentDetails;
    pushLine('--------------------------------');
    pushBytes(0x1b, 0x45, 0x01);
    pushLine('INSTALLMENT SCHEDULE:');
    pushBytes(0x1b, 0x45, 0x00);
    pushLine(padRow('Down Payment:', formatTk(inst.downPayment)));
    pushLine(padRow('Financed Amt:', formatTk(inst.totalFinanced)));
    pushLine(padRow('Tenure:', `${inst.durationMonths} Mos`));
    pushBytes(0x1b, 0x45, 0x01);
    pushLine(padRow('Monthly EMI:', formatTk(inst.monthlyAmount)));
    pushBytes(0x1b, 0x45, 0x00);
    if (inst.nextDueDate && remaining > 0) {
      pushLine(padRow('First/Next Due:', inst.nextDueDate));
    }
  }

  // Footer
  pushLine('--------------------------------');
  pushBytes(0x1b, 0x61, 0x01);
  pushLine('Thank you for your purchase!');
  pushLine(STORE_CONFIG.name);
  pushLine('Keep receipt for warranty.');

  // Feed 4 lines + Partial Cut
  pushBytes(0x0a, 0x0a, 0x0a, 0x0a);
  pushBytes(0x1d, 0x56, 0x42, 0x00);

  return new Uint8Array(bytes);
};

export const sendDataToBluetoothPrinter = async (data: Uint8Array): Promise<void> => {
  if (!writeCharacteristic || !connectedDevice?.gatt?.connected) {
    throw new Error('Bluetooth printer is not connected.');
  }

  const chunkSize = 100;
  for (let offset = 0; offset < data.length; offset += chunkSize) {
    const slice = data.subarray(offset, Math.min(offset + chunkSize, data.length));
    const chunk = new Uint8Array(slice);
    if (typeof writeCharacteristic.writeValueWithoutResponse === 'function' && writeCharacteristic.properties.writeWithoutResponse) {
      await writeCharacteristic.writeValueWithoutResponse(chunk);
    } else {
      await writeCharacteristic.writeValue(chunk);
    }
    if (offset + chunkSize < data.length) {
      await new Promise((resolve) => setTimeout(resolve, 25));
    }
  }
};

export const printViaBluetooth58mm = async (
  sale: SaleRecord,
  cashierName?: string
): Promise<{ success: boolean; deviceName: string }> => {
  const { deviceName } = await connectPrinter();
  const payload = buildEscPos58mmData(sale, cashierName);
  await sendDataToBluetoothPrinter(payload);
  return { success: true, deviceName };
};
