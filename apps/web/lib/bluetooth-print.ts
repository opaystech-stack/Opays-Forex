/**
 * Service d'impression Bluetooth mobile ESC/POS.
 * Utilise l'API Web Bluetooth standard pour communiquer avec des imprimantes
 * thermiques 58 mm / 80 mm.
 */

declare global {
  interface Navigator {
    bluetooth?: {
      requestDevice(options: {
        acceptAllDevices?: boolean;
        optionalServices?: string[];
      }): Promise<BluetoothDevice>;
    };
  }
  interface BluetoothDevice {
    gatt?: {
      connect(): Promise<BluetoothRemoteGATTServer>;
    };
  }
  interface BluetoothRemoteGATTServer {
    connected: boolean;
    disconnect(): void;
    getPrimaryService(uuid: string): Promise<BluetoothRemoteGATTService>;
  }
  interface BluetoothRemoteGATTService {
    getCharacteristic(uuid: string): Promise<BluetoothRemoteGATTCharacteristic>;
  }
  interface BluetoothRemoteGATTCharacteristic {
    writeValueWithoutResponse(value: Uint8Array | ArrayBufferView): Promise<void>;
  }
}

const ESC = 0x1b;
const GS = 0x1d;

function cmd(bytes: number[]): Uint8Array {
  return new Uint8Array(bytes);
}

export interface ReceiptData {
  title?: string;
  header?: string[];
  lines: Array<{ label: string; value: string; bold?: boolean }>;
  total: string;
  footer?: string[];
}

export class BluetoothPrinterService {
  private device: BluetoothDevice | null = null;
  private server: BluetoothRemoteGATTServer | null = null;
  private characteristic: BluetoothRemoteGATTCharacteristic | null = null;
  private serviceUuid = '000018f0-0000-1000-8000-00805f9b34fb'; // Common ESC/POS BLE service
  private characteristicUuid = '00002af1-0000-1000-8000-00805f9b34fb'; // Common write characteristic

  async connect(): Promise<void> {
    if (!navigator.bluetooth) {
      throw new Error('Web Bluetooth non supporté sur ce navigateur. Utilisez Chrome/Edge Android ou un PWA.');
    }

    try {
      this.device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: [this.serviceUuid, 'device_information'],
      });

      if (!this.device.gatt) throw new Error('L\'appareil ne supporte pas GATT.');
      this.server = await this.device.gatt.connect();
      const service = await this.server.getPrimaryService(this.serviceUuid);
      this.characteristic = await service.getCharacteristic(this.characteristicUuid);
    } catch (e) {
      this.disconnect();
      throw new Error(`Échec de connexion Bluetooth : ${(e as Error).message}`);
    }
  }

  disconnect(): void {
    if (this.server?.connected) {
      this.server.disconnect();
    }
    this.server = null;
    this.characteristic = null;
    this.device = null;
  }

  isConnected(): boolean {
    return !!this.characteristic && !!this.server?.connected;
  }

  buildReceipt(data: ReceiptData): Uint8Array {
    const chunks: Uint8Array[] = [];

    chunks.push(cmd([ESC, 0x40]));
    chunks.push(cmd([ESC, 0x61, 0x01]));
    chunks.push(cmd([GS, 0x21, 0x30]));
    chunks.push(this.textToBytes(data.title ?? 'OPAYSBIZ'));
    chunks.push(cmd([GS, 0x21, 0x00]));
    chunks.push(cmd([ESC, 0x61, 0x00]));
    chunks.push(cmd([0x0a, 0x0a]));

    if (data.header) {
      data.header.forEach((line) => {
        chunks.push(this.textToBytes(line));
        chunks.push(cmd([0x0a]));
      });
      chunks.push(cmd([0x0a]));
    }

    data.lines.forEach((line) => {
      const formatted = this.formatLine(line.label, line.value, 32);
      if (line.bold) chunks.push(cmd([ESC, 0x45, 0x01]));
      chunks.push(this.textToBytes(formatted));
      chunks.push(cmd([0x0a]));
      if (line.bold) chunks.push(cmd([ESC, 0x45, 0x00]));
    });

    chunks.push(this.textToBytes('--------------------------------'));
    chunks.push(cmd([0x0a]));

    chunks.push(cmd([ESC, 0x61, 0x01]));
    chunks.push(cmd([ESC, 0x45, 0x01]));
    chunks.push(this.textToBytes(`TOTAL : ${data.total}`));
    chunks.push(cmd([ESC, 0x45, 0x00]));
    chunks.push(cmd([ESC, 0x61, 0x00]));
    chunks.push(cmd([0x0a, 0x0a]));

    if (data.footer) {
      chunks.push(cmd([ESC, 0x61, 0x01]));
      data.footer.forEach((line) => {
        chunks.push(this.textToBytes(line));
        chunks.push(cmd([0x0a]));
      });
      chunks.push(cmd([ESC, 0x61, 0x00]));
    }

    chunks.push(cmd([0x0a, 0x0a, 0x0a]));
    chunks.push(cmd([GS, 0x56, 0x42, 0x30]));

    return this.concatArrays(chunks);
  }

  async printReceipt(data: ReceiptData): Promise<void> {
    if (!this.characteristic) {
      throw new Error('Aucune imprimante connectée. Connectez Bluetooth d\'abord.');
    }

    const payload = this.buildReceipt(data);
    const mtu = 512;
    for (let offset = 0; offset < payload.length; offset += mtu) {
      const slice = payload.slice(offset, offset + mtu);
      await this.characteristic.writeValueWithoutResponse(slice);
    }
  }

  private formatLine(label: string, value: string, width: number): string {
    const cleanLabel = label.slice(0, width - 3);
    const valueStr = value.slice(0, width - cleanLabel.length - 1);
    const dots = Math.max(1, width - cleanLabel.length - valueStr.length);
    return `${cleanLabel}${'.'.repeat(dots)}${valueStr}`.slice(0, width);
  }

  private textToBytes(text: string): Uint8Array {
    return new TextEncoder().encode(text);
  }

  private concatArrays(arrays: Uint8Array[]): Uint8Array {
    const total = arrays.reduce((acc, arr) => acc + arr.length, 0);
    const result = new Uint8Array(total);
    let offset = 0;
    arrays.forEach((arr) => {
      result.set(arr, offset);
      offset += arr.length;
    });
    return result;
  }
}

export const bluetoothPrinter = new BluetoothPrinterService();
