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
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import java.io.IOException;
import java.io.OutputStream;
import java.lang.reflect.Method;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final int REQ_BLUETOOTH_PERMISSIONS = 10042;
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService printExecutor = Executors.newSingleThreadExecutor();
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    public class AndroidPrintBridge {
        private final Context context;

        public AndroidPrintBridge(Context context) {
            this.context = context;
        }

        @JavascriptInterface
        public void printHtml(final String html) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    WebView printWebView = new WebView(context);
                    printWebView.getSettings().setJavaScriptEnabled(true);
                    printWebView.setWebViewClient(new WebViewClient() {
                        @Override
                        public void onPageFinished(WebView view, String url) {
                            PrintManager printManager = (PrintManager) context.getSystemService(Context.PRINT_SERVICE);
                            if (printManager != null) {
                                PrintDocumentAdapter printAdapter = view.createPrintDocumentAdapter("Struk-Tari-Jaya");
                                // 58mm width (~2283 mils) x 210mm (~8267 mils) receipt roll size
                                PrintAttributes.MediaSize receiptSize = new PrintAttributes.MediaSize(
                                    "RECEIPT_58MM",
                                    "Struk 58mm",
                                    2283,
                                    8267
                                );
                                PrintAttributes attrs = new PrintAttributes.Builder()
                                    .setMediaSize(receiptSize)
                                    .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                    .build();
                                printManager.print("Struk-Tari-Jaya", printAdapter, attrs);
                            }
                        }
                    });
                    printWebView.loadDataWithBaseURL("https://localhost", html, "text/html", "UTF-8", null);
                }
            });
        }
    }

    public class AndroidThermalBridge {
        private final Context context;

        public AndroidThermalBridge(Context context) {
            this.context = context;
        }

        @JavascriptInterface
        public boolean isBluetoothSupported() {
            return BluetoothAdapter.getDefaultAdapter() != null;
        }

        @JavascriptInterface
        public boolean isBluetoothEnabled() {
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            return adapter != null && adapter.isEnabled();
        }

        @JavascriptInterface
        public boolean hasBluetoothPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                return ContextCompat.checkSelfPermission(context, Manifest.permission.BLUETOOTH_CONNECT)
                    == PackageManager.PERMISSION_GRANTED;
            }
            return true;
        }

        @JavascriptInterface
        public void requestBluetoothPermission() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[] {
                                Manifest.permission.BLUETOOTH_CONNECT,
                                Manifest.permission.BLUETOOTH_SCAN
                            },
                            REQ_BLUETOOTH_PERMISSIONS
                        );
                    }
                });
            } else {
                notifyPermissionResult(true);
            }
        }

        @JavascriptInterface
        public void openBluetoothSettings() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    Intent intent = new Intent(Settings.ACTION_BLUETOOTH_SETTINGS);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                }
            });
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public String getPairedPrinters() {
            JSONArray result = new JSONArray();
            BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
            if (adapter == null || !adapter.isEnabled() || !hasBluetoothPermission()) {
                return result.toString();
            }

            try {
                Set<BluetoothDevice> bondedDevices = adapter.getBondedDevices();
                if (bondedDevices == null) {
                    return result.toString();
                }

                List<BluetoothDevice> sorted = new ArrayList<>(bondedDevices);
                Collections.sort(sorted, new Comparator<BluetoothDevice>() {
                    @Override
                    public int compare(BluetoothDevice a, BluetoothDevice b) {
                        boolean aLike = isLikelyPrinter(a);
                        boolean bLike = isLikelyPrinter(b);
                        if (aLike != bLike) {
                            return aLike ? -1 : 1;
                        }
                        String nameA = a.getName() != null ? a.getName() : "";
                        String nameB = b.getName() != null ? b.getName() : "";
                        return nameA.compareToIgnoreCase(nameB);
                    }
                });

                for (BluetoothDevice device : sorted) {
                    JSONObject obj = new JSONObject();
                    String name = device.getName();
                    obj.put("name", name != null && !name.trim().isEmpty() ? name : "Perangkat Bluetooth");
                    obj.put("address", device.getAddress());
                    obj.put("isPrinterLike", isLikelyPrinter(device));
                    obj.put("deviceType", getDeviceTypeLabel(device.getType()));
                    result.put(obj);
                }
            } catch (Exception ignored) {
                return new JSONArray().toString();
            }

            return result.toString();
        }

        @SuppressLint("MissingPermission")
        @JavascriptInterface
        public void printEscPos(final String macAddress, final String base64Data, final String callbackId) {
            printExecutor.execute(new Runnable() {
                @Override
                public void run() {
                    BluetoothAdapter adapter = BluetoothAdapter.getDefaultAdapter();
                    if (adapter == null) {
                        notifyPrintResult(callbackId, false, "Perangkat ini tidak mendukung Bluetooth.");
                        return;
                    }
                    if (!adapter.isEnabled()) {
                        notifyPrintResult(callbackId, false, "Bluetooth HP belum aktif. Silakan aktifkan Bluetooth terlebih dahulu.");
                        return;
                    }
                    if (!hasBluetoothPermission()) {
                        notifyPrintResult(callbackId, false, "Izin Bluetooth belum diberikan.");
                        return;
                    }
                    if (macAddress == null || macAddress.trim().isEmpty()) {
                        notifyPrintResult(callbackId, false, "Printer Bluetooth belum dipilih.");
                        return;
                    }

                    byte[] payload;
                    try {
                        payload = Base64.decode(base64Data, Base64.DEFAULT);
                    } catch (Exception e) {
                        notifyPrintResult(callbackId, false, "Data struk tidak valid.");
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
                        notifyPrintResult(callbackId, false, "Alamat Bluetooth printer tidak valid.");
                        return;
                    }

                    int deviceType = device.getType();
                    if (deviceType == BluetoothDevice.DEVICE_TYPE_LE) {
                        printViaBleGatt(device, payload, callbackId, null);
                        return;
                    }

                    // Try Classic SPP / RFCOMM (Insecure first, then Secure, then reflection channels)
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
                        notifyPrintResult(callbackId, true, "");
                        return;
                    } catch (Exception e) {
                        rfcommError = e.getMessage() != null ? e.getMessage() : "Koneksi Classic SPP gagal";
                    } finally {
                        if (socket != null) {
                            try {
                                socket.close();
                            } catch (IOException ignored) {
                            }
                        }
                    }

                    // If Classic RFCOMM failed and device may support BLE (DUAL or UNKNOWN), try BLE GATT fallback
                    if (deviceType != BluetoothDevice.DEVICE_TYPE_CLASSIC) {
                        printViaBleGatt(device, payload, callbackId, rfcommError);
                    } else {
                        notifyPrintResult(
                            callbackId,
                            false,
                            "Gagal terhubung ke printer (" + rfcommError + "). Pastikan printer menyala & tidak sedang dipakai aplikasi lain."
                        );
                    }
                }
            });
        }

        @SuppressLint("MissingPermission")
        private BluetoothSocket openPrinterSocket(BluetoothDevice device) throws IOException {
            IOException lastErr = null;

            // 1. Insecure RFCOMM SPP (most compatible with RPP02N / BT 4.0 58mm printers on Android 10+)
            BluetoothSocket s1 = null;
            try {
                s1 = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID);
                s1.connect();
                return s1;
            } catch (IOException e) {
                lastErr = e;
                closeQuietly(s1);
            }

            // 2. Secure RFCOMM SPP
            BluetoothSocket s2 = null;
            try {
                s2 = device.createRfcommSocketToServiceRecord(SPP_UUID);
                s2.connect();
                return s2;
            } catch (IOException e) {
                lastErr = e;
                closeQuietly(s2);
            }

            // 3. Reflection Insecure RFCOMM channel 1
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

            // 4. Reflection Secure RFCOMM channel 1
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
            final String callbackId,
            final String priorRfcommError
        ) {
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
                        notifyPrintResult(
                            callbackId,
                            false,
                            "Gagal mencetak ke printer: " + reason + " Pastikan printer menyala & dekat dengan HP."
                        );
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
                            notifyPrintResult(
                                callbackId,
                                false,
                                "Koneksi BLE terputus dari printer" + extra + ". Pastikan printer menyala."
                            );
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
                                    notifyPrintResult(callbackId, true, "");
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
                        notifyPrintResult(callbackId, false, msg);
                    }
                }
            };

            mainHandler.post(new Runnable() {
                @Override
                public void run() {
                    try {
                        gattHolder[0] = device.connectGatt(context, false, gattCallback, BluetoothDevice.TRANSPORT_LE);
                    } catch (Exception e) {
                        if (finished.compareAndSet(false, true)) {
                            mainHandler.removeCallbacks(timeoutTask);
                            notifyPrintResult(callbackId, false, "Gagal memulai koneksi BLE: " + e.getMessage());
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
    }

    private void notifyPrintResult(final String callbackId, final boolean success, final String errorMessage) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (bridge != null && bridge.getWebView() != null) {
                    String js = "window.__onThermalPrintResult && window.__onThermalPrintResult("
                        + JSONObject.quote(callbackId) + ", "
                        + (success ? "true" : "false") + ", "
                        + JSONObject.quote(errorMessage != null ? errorMessage : "") + ");";
                    bridge.getWebView().evaluateJavascript(js, null);
                }
            }
        });
    }

    private void notifyPermissionResult(final boolean granted) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (bridge != null && bridge.getWebView() != null) {
                    String js = "window.__onBluetoothPermissionResult && window.__onBluetoothPermissionResult("
                        + (granted ? "true" : "false") + ");";
                    bridge.getWebView().evaluateJavascript(js, null);
                }
            }
        });
    }

    @Override
    public void onRequestPermissionsResult(
        int requestCode,
        @NonNull String[] permissions,
        @NonNull int[] grantResults
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQ_BLUETOOTH_PERMISSIONS) {
            boolean granted = false;
            if (grantResults.length > 0) {
                granted = grantResults[0] == PackageManager.PERMISSION_GRANTED;
            }
            notifyPermissionResult(granted);
        }
    }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ThermalPrinterPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().addJavascriptInterface(new AndroidPrintBridge(this), "AndroidPrint");
            bridge.getWebView().addJavascriptInterface(new AndroidThermalBridge(this), "AndroidThermalPrint");
        }
    }

    @Override
    public void onDestroy() {
        printExecutor.shutdownNow();
        super.onDestroy();
    }
}
