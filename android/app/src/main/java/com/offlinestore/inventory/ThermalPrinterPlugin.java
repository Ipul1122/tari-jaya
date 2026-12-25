package com.offlinestore.inventory;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.BluetoothSocket;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanResult;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.util.Base64;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

@CapacitorPlugin(
    name = "ThermalPrinter",
    permissions = {
        @Permission(
            alias = "bluetooth",
            strings = {
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN
            }
        ),
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        )
    }
)
public class ThermalPrinterPlugin extends Plugin {

    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService printExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    private boolean hasBtConnectPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            boolean connect = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_CONNECT)
                == PackageManager.PERMISSION_GRANTED;
            boolean scan = ContextCompat.checkSelfPermission(getContext(), Manifest.permission.BLUETOOTH_SCAN)
                == PackageManager.PERMISSION_GRANTED;
            return connect && scan;
        }
        return ContextCompat.checkSelfPermission(getContext(), Manifest.permission.ACCESS_FINE_LOCATION)
            == PackageManager.PERMISSION_GRANTED;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        JSObject ret = new JSObject();
        ret.put("supported", adapter != null);
        ret.put("enabled", adapter != null && adapter.isEnabled());
        ret.put("hasPermission", hasBtConnectPermission());
        ret.put("sdkInt", Build.VERSION.SDK_INT);
        call.resolve(ret);
    }

    @PluginMethod
    public void requestBtPermission(PluginCall call) {
        if (hasBtConnectPermission()) {
            JSObject ret = new JSObject();
            ret.put("granted", true);
            call.resolve(ret);
            return;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            requestPermissionForAlias("bluetooth", call, "bluetoothPermsCallback");
        } else {
            requestPermissionForAlias("location", call, "bluetoothPermsCallback");
        }
    }

    @PermissionCallback
    private void bluetoothPermsCallback(PluginCall call) {
        boolean granted = hasBtConnectPermission();
        JSObject ret = new JSObject();
        ret.put("granted", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void openBluetoothSettings(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(intent);
        call.resolve();
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void enableBluetooth(PluginCall call) {
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null) {
            call.reject("Perangkat ini tidak mendukung Bluetooth.");
            return;
        }
        if (adapter.isEnabled()) {
            JSObject ret = new JSObject();
            ret.put("enabled", true);
            call.resolve(ret);
            return;
        }
        try {
            Intent enableIntent = new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE);
            enableIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(enableIntent);
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            ret.put("prompted", true);
            call.resolve(ret);
        } catch (Exception e) {
            Intent settingsIntent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
            settingsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settingsIntent);
            JSObject ret = new JSObject();
            ret.put("enabled", false);
            ret.put("prompted", true);
            call.resolve(ret);
        }
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void scanPrinters(final PluginCall call) {
        final BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled() || !hasBtConnectPermission()) {
            JSObject ret = new JSObject();
            ret.put("printers", new JSArray());
            call.resolve(ret);
            return;
        }

        final Map<String, BluetoothDevice> foundMap = new LinkedHashMap<>();
        int pairedCount = 0;
        try {
            Set<BluetoothDevice> bonded = adapter.getBondedDevices();
            if (bonded != null) {
                for (BluetoothDevice d : bonded) {
                    if (d != null && d.getAddress() != null) {
                        foundMap.put(d.getAddress(), d);
                        pairedCount++;
                    }
                }
            }
        } catch (Exception ignored) {
        }

        final int initialPairedCount = pairedCount;
        final AtomicBoolean resolved = new AtomicBoolean(false);
        final Context ctx = getContext();
        final boolean[] discoveryStarted = new boolean[] { false };
        final boolean[] bleScanStarted = new boolean[] { false };
        final String[] scanError = new String[] { "" };

        final BroadcastReceiver receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (BluetoothDevice.ACTION_FOUND.equals(intent.getAction())) {
                    BluetoothDevice device = intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE);
                    if (device != null && device.getAddress() != null) {
                        synchronized (foundMap) {
                            foundMap.put(device.getAddress(), device);
                        }
                    }
                }
            }
        };

        final BluetoothLeScanner bleScanner = adapter.getBluetoothLeScanner();
        final ScanCallback bleCallback = new ScanCallback() {
            @Override
            public void onScanResult(int callbackType, ScanResult result) {
                if (result == null) return;
                BluetoothDevice device = result.getDevice();
                if (device != null && device.getAddress() != null) {
                    synchronized (foundMap) {
                        if (!foundMap.containsKey(device.getAddress())) {
                            foundMap.put(device.getAddress(), device);
                        }
                    }
                }
            }
        };

        try {
            IntentFilter filter = new IntentFilter(BluetoothDevice.ACTION_FOUND);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                ctx.registerReceiver(receiver, filter, Context.RECEIVER_EXPORTED);
            } else {
                ctx.registerReceiver(receiver, filter);
            }
            if (adapter.isDiscovering()) {
                adapter.cancelDiscovery();
            }
            discoveryStarted[0] = adapter.startDiscovery();
        } catch (Exception e) {
            scanError[0] = e.getMessage() != null ? e.getMessage() : "Classic scan gagal";
        }

        try {
            if (bleScanner != null) {
                bleScanner.startScan(bleCallback);
                bleScanStarted[0] = true;
            }
        } catch (Exception e) {
            if (scanError[0].isEmpty()) {
                scanError[0] = e.getMessage() != null ? e.getMessage() : "BLE scan gagal";
            }
        }

        mainHandler.postDelayed(new Runnable() {
            @Override
            public void run() {
                if (!resolved.compareAndSet(false, true)) return;
                try {
                    if (adapter.isDiscovering()) {
                        adapter.cancelDiscovery();
                    }
                } catch (Exception ignored) {
                }
                try {
                    if (bleScanner != null && bleScanStarted[0]) {
                        bleScanner.stopScan(bleCallback);
                    }
                } catch (Exception ignored) {
                }
                try {
                    ctx.unregisterReceiver(receiver);
                } catch (Exception ignored) {
                }

                List<BluetoothDevice> list;
                synchronized (foundMap) {
                    list = new ArrayList<>(foundMap.values());
                }
                Collections.sort(list, new Comparator<BluetoothDevice>() {
                    @Override
                    public int compare(BluetoothDevice a, BluetoothDevice b) {
                        boolean aLike = isLikelyPrinter(a);
                        boolean bLike = isLikelyPrinter(b);
                        if (aLike != bLike) return aLike ? -1 : 1;
                        String nameA = a.getName() != null ? a.getName() : "";
                        String nameB = b.getName() != null ? b.getName() : "";
                        return nameA.compareToIgnoreCase(nameB);
                    }
                });

                JSArray arr = new JSArray();
                for (BluetoothDevice device : list) {
                    try {
                        JSObject obj = new JSObject();
                        String name = device.getName();
                        obj.put("name", name != null && !name.trim().isEmpty() ? name : "Perangkat (" + device.getAddress() + ")");
                        obj.put("address", device.getAddress());
                        obj.put("isPrinterLike", isLikelyPrinter(device));
                        obj.put("deviceType", getDeviceTypeLabel(device.getType()));
                        obj.put("isPaired", device.getBondState() == BluetoothDevice.BOND_BONDED);
                        arr.put(obj);
                    } catch (Exception ignored) {
                    }
                }

                JSObject ret = new JSObject();
                ret.put("printers", arr);
                ret.put("pairedCount", initialPairedCount);
                ret.put("discoveryStarted", discoveryStarted[0]);
                ret.put("bleScanStarted", bleScanStarted[0]);
                ret.put("scanError", scanError[0]);
                call.resolve(ret);
            }
        }, 5000);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void getPairedPrinters(PluginCall call) {
        JSArray result = new JSArray();
        BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
        if (adapter == null || !adapter.isEnabled() || !hasBtConnectPermission()) {
            JSObject ret = new JSObject();
            ret.put("printers", result);
            call.resolve(ret);
            return;
        }

        try {
            Set<BluetoothDevice> bondedDevices = adapter.getBondedDevices();
            if (bondedDevices != null) {
                List<BluetoothDevice> sorted = new ArrayList<>(bondedDevices);
                Collections.sort(sorted, new Comparator<BluetoothDevice>() {
                    @Override
                    public int compare(BluetoothDevice a, BluetoothDevice b) {
                        boolean aLike = isLikelyPrinter(a);
                        boolean bLike = isLikelyPrinter(b);
                        if (aLike != bLike) return aLike ? -1 : 1;
                        String nameA = a.getName() != null ? a.getName() : "";
                        String nameB = b.getName() != null ? b.getName() : "";
                        return nameA.compareToIgnoreCase(nameB);
                    }
                });

                for (BluetoothDevice device : sorted) {
                    JSObject obj = new JSObject();
                    String name = device.getName();
                    obj.put("name", name != null && !name.trim().isEmpty() ? name : "Perangkat Bluetooth");
                    obj.put("address", device.getAddress());
                    obj.put("isPrinterLike", isLikelyPrinter(device));
                    obj.put("deviceType", getDeviceTypeLabel(device.getType()));
                    result.put(obj);
                }
            }
        } catch (Exception ignored) {
        }

        JSObject ret = new JSObject();
        ret.put("printers", result);
        call.resolve(ret);
    }

    @SuppressLint("MissingPermission")
    @PluginMethod
    public void printEscPos(final PluginCall call) {
        final String macAddress = call.getString("macAddress", "");
        final String base64Data = call.getString("base64Data", "");

        printExecutor.execute(new Runnable() {
            @Override
            public void run() {
                BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                if (adapter == null) {
                    call.reject("Perangkat ini tidak mendukung Bluetooth.");
                    return;
                }
                if (!adapter.isEnabled()) {
                    call.reject("Bluetooth HP belum aktif. Silakan aktifkan Bluetooth terlebih dahulu.");
                    return;
                }
                if (!hasBtConnectPermission()) {
                    call.reject("Izin Bluetooth belum diberikan.");
                    return;
                }
                if (macAddress == null || macAddress.trim().isEmpty()) {
                    call.reject("Printer Bluetooth belum dipilih.");
                    return;
                }

                byte[] payload;
                try {
                    payload = Base64.decode(base64Data, Base64.DEFAULT);
                } catch (Exception e) {
                    call.reject("Data struk tidak valid.");
                    return;
                }

                try {
                    if (adapter.isDiscovering()) {
                        adapter.cancelDiscovery();
                    }
                } catch (Exception ignored) {
                }

                BluetoothDevice device;
                try {
                    device = adapter.getRemoteDevice(macAddress.trim());
                } catch (Exception e) {
                    call.reject("Alamat Bluetooth printer tidak valid.");
                    return;
                }

                int deviceType = device.getType();
                if (deviceType == BluetoothDevice.DEVICE_TYPE_LE) {
                    printViaBleGatt(device, payload, call, null);
                    return;
                }

                BluetoothSocket socket = null;
                String rfcommError = null;
                try {
                    socket = openPrinterSocket(device);
                    OutputStream out = socket.getOutputStream();
                    int chunkSize = 512;
                    for (int offset = 0; offset < payload.length; offset += chunkSize) {
                        int len = Math.min(chunkSize, payload.length - offset);
                        out.write(payload, offset, len);
                        out.flush();
                        if (offset + len < payload.length) {
                            Thread.sleep(25);
                        }
                    }
                    out.flush();
                    Thread.sleep(450);
                    call.resolve();
                    return;
                } catch (Exception e) {
                    rfcommError = e.getMessage() != null ? e.getMessage() : "Koneksi Classic SPP gagal";
                } finally {
                    closeQuietly(socket);
                }

                if (deviceType != BluetoothDevice.DEVICE_TYPE_CLASSIC) {
                    printViaBleGatt(device, payload, call, rfcommError);
                } else {
                    call.reject("Gagal terhubung ke printer (" + rfcommError + "). Pastikan printer menyala & tidak sedang dipakai aplikasi lain.");
                }
            }
        });
    }

    @SuppressLint("MissingPermission")
    private BluetoothSocket openPrinterSocket(BluetoothDevice device) throws IOException {
        IOException lastErr = null;

        BluetoothSocket s1 = null;
        try {
            s1 = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
            s1.connect();
            return s1;
        } catch (IOException e) {
            lastErr = e;
            closeQuietly(s1);
        }

        BluetoothSocket s2 = null;
        try {
            s2 = device.createRfcommSocketToServiceRecord(SPP_UUID);
            s2.connect();
            return s2;
        } catch (IOException e) {
            lastErr = e;
            closeQuietly(s2);
        }

        BluetoothSocket s3 = null;
        try {
            Method m = device.getClass().getMethod("createInsecureRfcommSocket", int.class);
            s3 = (BluetoothSocket) m.invoke(device, 1);
            if (s3 != null) {
                s3.connect();
                return s3;
            }
        } catch (Exception e) {
            closeQuietly(s3);
        }

        BluetoothSocket s4 = null;
        try {
            Method m = device.getClass().getMethod("createRfcommSocket", int.class);
            s4 = (BluetoothSocket) m.invoke(device, 1);
            if (s4 != null) {
                s4.connect();
                return s4;
            }
        } catch (Exception e) {
            closeQuietly(s4);
        }

        throw lastErr != null ? lastErr : new IOException("Tidak dapat membuka koneksi Bluetooth ke printer");
    }

    @SuppressLint("MissingPermission")
    private void printViaBleGatt(
        final BluetoothDevice device,
        final byte[] payload,
        final PluginCall call,
        final String priorRfcommError
    ) {
        final Context ctx = getContext();
        final AtomicBoolean finished = new AtomicBoolean(false);
        final BluetoothGatt[] gattHolder = new BluetoothGatt[1];

        final Runnable timeoutTask = new Runnable() {
            @Override
            public void run() {
                if (finished.compareAndSet(false, true)) {
                    closeGattQuietly(gattHolder[0]);
                    String reason = priorRfcommError != null
                        ? "Classic SPP (" + priorRfcommError + ") & BLE timeout."
                        : "Waktu koneksi BLE ke printer habis.";
                    call.reject("Gagal mencetak ke printer: " + reason + " Pastikan printer menyala & dekat dengan HP.");
                }
            }
        };
        mainHandler.postDelayed(timeoutTask, 12000);

        BluetoothGattCallback gattCallback = new BluetoothGattCallback() {
            private BluetoothGattCharacteristic writeChar = null;
            private int chunkSize = 20;
            private int offset = 0;

            @Override
            public void onConnectionStateChange(BluetoothGatt gatt, int status, int newState) {
                if (finished.get()) return;
                if (newState == BluetoothProfile.STATE_CONNECTED) {
                    gatt.requestMtu(247);
                    mainHandler.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            if (!finished.get() && writeChar == null) {
                                gatt.discoverServices();
                            }
                        }
                    }, 400);
                } else if (newState == BluetoothProfile.STATE_DISCONNECTED) {
                    if (finished.compareAndSet(false, true)) {
                        mainHandler.removeCallbacks(timeoutTask);
                        closeGattQuietly(gatt);
                        String extra = priorRfcommError != null ? " (RFCOMM: " + priorRfcommError + ")" : "";
                        call.reject("Koneksi BLE terputus dari printer" + extra + ". Pastikan printer menyala.");
                    }
                }
            }

            @Override
            public void onMtuChanged(BluetoothGatt gatt, int mtu, int status) {
                if (status == BluetoothGatt.GATT_SUCCESS && mtu > 23) {
                    chunkSize = Math.min(180, mtu - 3);
                }
            }

            @Override
            public void onServicesDiscovered(BluetoothGatt gatt, int status) {
                if (finished.get()) return;
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    failBle(gatt, "Gagal membaca layanan BLE printer.");
                    return;
                }
                writeChar = findWritablePrinterCharacteristic(gatt);
                if (writeChar == null) {
                    failBle(gatt, "Karakteristik cetak BLE tidak ditemukan di printer.");
                    return;
                }
                int props = writeChar.getProperties();
                if ((props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) {
                    writeChar.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_NO_RESPONSE);
                } else {
                    writeChar.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);
                }
                sendNextChunk(gatt);
            }

            @Override
            public void onCharacteristicWrite(BluetoothGatt gatt, BluetoothGattCharacteristic characteristic, int status) {
                if (finished.get()) return;
                if (status != BluetoothGatt.GATT_SUCCESS) {
                    failBle(gatt, "Gagal mengirim data ke printer BLE (status " + status + ").");
                    return;
                }
                sendNextChunk(gatt);
            }

            private void sendNextChunk(final BluetoothGatt gatt) {
                if (finished.get()) return;
                if (offset >= payload.length) {
                    mainHandler.postDelayed(new Runnable() {
                        @Override
                        public void run() {
                            if (finished.compareAndSet(false, true)) {
                                mainHandler.removeCallbacks(timeoutTask);
                                closeGattQuietly(gatt);
                                call.resolve();
                            }
                        }
                    }, 300);
                    return;
                }

                int end = Math.min(offset + chunkSize, payload.length);
                byte[] chunk = Arrays.copyOfRange(payload, offset, end);
                offset = end;

                boolean initiated;
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    int writeType = writeChar.getWriteType();
                    initiated = gatt.writeCharacteristic(writeChar, chunk, writeType)
                        == android.bluetooth.BluetoothStatusCodes.SUCCESS;
                } else {
                    writeChar.setValue(chunk);
                    initiated = gatt.writeCharacteristic(writeChar);
                }

                if (!initiated) {
                    failBle(gatt, "Gagal menulis chunk data ke printer BLE.");
                }
            }

            private void failBle(BluetoothGatt gatt, String msg) {
                if (finished.compareAndSet(false, true)) {
                    mainHandler.removeCallbacks(timeoutTask);
                    closeGattQuietly(gatt);
                    call.reject(msg);
                }
            }
        };

        mainHandler.post(new Runnable() {
            @Override
            public void run() {
                try {
                    gattHolder[0] = device.connectGatt(ctx, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
                } catch (Exception e) {
                    if (finished.compareAndSet(false, true)) {
                        mainHandler.removeCallbacks(timeoutTask);
                        call.reject("Gagal memulai koneksi BLE: " + e.getMessage());
                    }
                }
            }
        });
    }

    private BluetoothGattCharacteristic findWritablePrinterCharacteristic(BluetoothGatt gatt) {
        String[] preferredServices = new String[] {
            "000018f0", "0000ff00", "49535343", "e7810a71", "0000ae30", "0000ffe0"
        };
        List<BluetoothGattService> services = gatt.getServices();
        if (services == null) return null;

        for (String prefix : preferredServices) {
            for (BluetoothGattService service : services) {
                String sUuid = service.getUuid().toString().toLowerCase(Locale.ROOT);
                if (sUuid.startsWith(prefix)) {
                    BluetoothGattCharacteristic c = pickWritableCharacteristic(service.getCharacteristics());
                    if (c != null) return c;
                }
            }
        }

        for (BluetoothGattService service : services) {
            String sUuid = service.getUuid().toString().toLowerCase(Locale.ROOT);
            if (sUuid.startsWith("00001800") || sUuid.startsWith("00001801")
                || sUuid.startsWith("0000180a") || sUuid.startsWith("0000180f")) {
                continue;
            }
            BluetoothGattCharacteristic c = pickWritableCharacteristic(service.getCharacteristics());
            if (c != null) return c;
        }
        return null;
    }

    private BluetoothGattCharacteristic pickWritableCharacteristic(List<BluetoothGattCharacteristic> chars) {
        if (chars == null) return null;
        BluetoothGattCharacteristic fallbackWrite = null;
        for (BluetoothGattCharacteristic c : chars) {
            int props = c.getProperties();
            if ((props & BluetoothGattCharacteristic.PROPERTY_WRITE_NO_RESPONSE) != 0) {
                return c;
            }
            if ((props & BluetoothGattCharacteristic.PROPERTY_WRITE) != 0 && fallbackWrite == null) {
                fallbackWrite = c;
            }
        }
        return fallbackWrite;
    }

    private void closeQuietly(BluetoothSocket socket) {
        if (socket != null) {
            try {
                socket.close();
            } catch (IOException ignored) {
            }
        }
    }

    @SuppressLint("MissingPermission")
    private void closeGattQuietly(BluetoothGatt gatt) {
        if (gatt != null) {
            try {
                gatt.disconnect();
            } catch (Exception ignored) {
            }
            try {
                gatt.close();
            } catch (Exception ignored) {
            }
        }
    }

    private String getDeviceTypeLabel(int type) {
        if (type == BluetoothDevice.DEVICE_TYPE_CLASSIC) return "Classic";
        if (type == BluetoothDevice.DEVICE_TYPE_LE) return "BLE";
        if (type == BluetoothDevice.DEVICE_TYPE_DUAL) return "Dual";
        return "Bluetooth";
    }

    @SuppressLint("MissingPermission")
    private boolean isLikelyPrinter(BluetoothDevice device) {
        if (device == null) return false;
        BluetoothClass btClass = device.getBluetoothClass();
        if (btClass != null && btClass.getMajorDeviceClass() == BluetoothClass.Device.Major.IMAGING) {
            return true;
        }
        String name = device.getName();
        if (name == null) return false;
        String lower = name.toLowerCase(Locale.ROOT);
        String[] keywords = new String[] {
            "rpp", "pos", "print", "thermal", "mpt", "mtp", "58", "80",
            "eppos", "panda", "xprinter", "zjiang", "blueprint", "kassen", "vsc", "gprinter"
        };
        for (String kw : keywords) {
            if (lower.contains(kw)) {
                return true;
            }
        }
        return false;
    }

    @Override
    protected void handleOnDestroy() {
        printExecutor.shutdownNow();
        super.handleOnDestroy();
    }
}
