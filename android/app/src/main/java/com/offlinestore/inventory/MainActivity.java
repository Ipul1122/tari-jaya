package com.offlinestore.inventory;

import android.Manifest;
import android.annotation.SuppressLint;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothClass;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothSocket;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Bundle;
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
import java.util.Collections;
import java.util.Comparator;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private static final int REQ_BLUETOOTH_PERMISSIONS = 10042;
    private static final UUID SPP_UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB");
    private final ExecutorService printExecutor = Executors.newSingleThreadExecutor();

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
                                printManager.print("Struk-Tari-Jaya", printAdapter, new PrintAttributes.Builder().build());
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

                    BluetoothSocket socket = null;
                    try {
                        if (adapter.isDiscovering()) {
                            adapter.cancelDiscovery();
                        }
                    } catch (Exception ignored) {
                    }

                    try {
                        BluetoothDevice device = adapter.getRemoteDevice(macAddress.trim());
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
                        // Give budget 58mm printers (e.g. RPP02N) time to drain buffer before closing socket
                        Thread.sleep(400);

                        notifyPrintResult(callbackId, true, "");
                    } catch (Exception e) {
                        String msg = e.getMessage() != null ? e.getMessage() : "Koneksi Bluetooth gagal";
                        notifyPrintResult(
                            callbackId,
                            false,
                            "Gagal terhubung ke printer. Pastikan printer menyala & berada dalam jangkauan. (" + msg + ")"
                        );
                    } finally {
                        if (socket != null) {
                            try {
                                socket.close();
                            } catch (IOException ignored) {
                            }
                        }
                    }
                }
            });
        }

        @SuppressLint("MissingPermission")
        private BluetoothSocket openPrinterSocket(BluetoothDevice device) throws IOException {
            BluetoothSocket socket = null;
            try {
                socket = device.createRfcommSocketToServiceRecord(SPP_UUID);
                socket.connect();
                return socket;
            } catch (IOException primaryErr) {
                if (socket != null) {
                    try {
                        socket.close();
                    } catch (IOException ignored) {
                    }
                }
                // Fallback for OEM 58mm printers (RPP02N / Zjiang) on certain Android stacks
                try {
                    Method m = device.getClass().getMethod("createRfcommSocket", int.class);
                    BluetoothSocket fallbackSocket = (BluetoothSocket) m.invoke(device, 1);
                    if (fallbackSocket == null) {
                        throw primaryErr;
                    }
                    fallbackSocket.connect();
                    return fallbackSocket;
                } catch (Exception fallbackErr) {
                    throw primaryErr;
                }
            }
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
