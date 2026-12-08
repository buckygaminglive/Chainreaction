package com.designdynastystudios.fissile;

import android.content.Context;
import android.net.wifi.WifiManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.java_websocket.WebSocket;
import org.java_websocket.client.WebSocketClient;
import org.java_websocket.handshake.ClientHandshake;
import org.java_websocket.handshake.ServerHandshake;
import org.java_websocket.server.WebSocketServer;

import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Local multiplayer over Wi-Fi or a phone's hotspot, with no internet.
 *
 * The host phone runs a small WebSocket server; the game's room logic runs in
 * the page (src/lan/hostRoom.ts) and this class only moves text frames between
 * sockets and JavaScript. Once a second the host broadcasts a UDP beacon
 * (a little JSON: name, players, port) so joining phones can list the game
 * without anyone typing an address. A joining phone's connection also goes
 * through here, because the page is served over https and may not open a
 * plain ws:// socket itself.
 */
@CapacitorPlugin(name = "Lan")
public class LanPlugin extends Plugin {
    private static final int BEACON_PORT = 47811;

    private WebSocketServer server;
    private final Map<Integer, WebSocket> conns = new ConcurrentHashMap<>();
    private final AtomicInteger nextId = new AtomicInteger(0);
    private PluginCall pendingHost;

    private volatile String beacon = "";
    private Thread beaconThread;
    private volatile boolean beaconing = false;

    private WebSocketClient client;

    private DatagramSocket discoverSocket;
    private Thread discoverThread;
    private volatile boolean discovering = false;
    private WifiManager.MulticastLock multicastLock;

    // ------------------------------------------------------------------ host

    @PluginMethod
    public void startHost(PluginCall call) {
        stopHostInternal();
        int port = call.getInt("port", 47810);
        beacon = call.getString("beacon", "");
        pendingHost = call;
        server = new WebSocketServer(new InetSocketAddress(port)) {
            @Override
            public void onOpen(WebSocket conn, ClientHandshake handshake) {
                int id = nextId.incrementAndGet();
                conn.setAttachment(id);
                conns.put(id, conn);
                JSObject e = new JSObject();
                e.put("cid", id);
                e.put("path", handshake.getResourceDescriptor());
                notifyListeners("hostOpen", e);
            }

            @Override
            public void onClose(WebSocket conn, int code, String reason, boolean remote) {
                Integer id = conn.getAttachment();
                if (id == null) return;
                conns.remove(id);
                JSObject e = new JSObject();
                e.put("cid", id);
                e.put("code", code);
                notifyListeners("hostClose", e);
            }

            @Override
            public void onMessage(WebSocket conn, String message) {
                Integer id = conn.getAttachment();
                if (id == null) return;
                JSObject e = new JSObject();
                e.put("cid", id);
                e.put("data", message);
                notifyListeners("hostMessage", e);
            }

            @Override
            public void onError(WebSocket conn, Exception ex) {
                if (conn == null && pendingHost != null) {
                    // The server never came up: port taken, no network.
                    pendingHost.reject("Could not start hosting: " + ex.getMessage());
                    pendingHost = null;
                }
            }

            @Override
            public void onStart() {
                if (pendingHost == null) return;
                JSObject res = new JSObject();
                res.put("port", getPort());
                res.put("addresses", new JSArray(localAddresses()));
                pendingHost.resolve(res);
                pendingHost = null;
            }
        };
        server.setReuseAddr(true);
        // A phone that walks out of range is noticed within ~15 s.
        server.setConnectionLostTimeout(15);
        server.start();
        startBeacon(port);
    }

    @PluginMethod
    public void setBeacon(PluginCall call) {
        beacon = call.getString("beacon", beacon);
        call.resolve();
    }

    @PluginMethod
    public void hostSend(PluginCall call) {
        Integer cid = call.getInt("cid");
        String data = call.getString("data", "");
        WebSocket conn = cid == null ? null : conns.get(cid);
        if (conn != null && conn.isOpen()) {
            try {
                conn.send(data);
            } catch (Exception ignored) {
                // Closing under us; the close event follows.
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void hostClose(PluginCall call) {
        Integer cid = call.getInt("cid");
        WebSocket conn = cid == null ? null : conns.get(cid);
        if (conn != null) {
            int code = call.getInt("code", 1000);
            // 1005/1006 may not be sent on the wire.
            if (code == 1005 || code == 1006) code = 1000;
            conn.close(code, call.getString("reason", ""));
        }
        call.resolve();
    }

    @PluginMethod
    public void stopHost(PluginCall call) {
        stopHostInternal();
        call.resolve();
    }

    private void stopHostInternal() {
        beaconing = false;
        if (beaconThread != null) beaconThread.interrupt();
        beaconThread = null;
        if (server != null) {
            try {
                server.stop(500);
            } catch (Exception ignored) {
            }
        }
        server = null;
        conns.clear();
        if (pendingHost != null) {
            pendingHost.reject("Hosting stopped");
            pendingHost = null;
        }
    }

    private void startBeacon(final int port) {
        beaconing = true;
        beaconThread = new Thread(() -> {
            DatagramSocket sock = null;
            try {
                sock = new DatagramSocket();
                sock.setBroadcast(true);
                while (beaconing) {
                    byte[] bytes = beacon.getBytes(StandardCharsets.UTF_8);
                    for (InetAddress target : broadcastTargets()) {
                        try {
                            sock.send(new DatagramPacket(bytes, bytes.length, target, BEACON_PORT));
                        } catch (Exception ignored) {
                            // One interface refusing is fine; the others still go.
                        }
                    }
                    Thread.sleep(1000);
                }
            } catch (InterruptedException ignored) {
            } catch (Exception ignored) {
            } finally {
                if (sock != null) sock.close();
            }
        }, "fissile-lan-beacon");
        beaconThread.setDaemon(true);
        beaconThread.start();
    }

    // ---------------------------------------------------------------- client

    @PluginMethod
    public void connect(PluginCall call) {
        disconnectInternal();
        String url = call.getString("url");
        if (url == null) {
            call.reject("No address");
            return;
        }
        try {
            client = new WebSocketClient(new URI(url)) {
                @Override
                public void onOpen(ServerHandshake handshake) {
                    notifyListeners("clientOpen", new JSObject());
                }

                @Override
                public void onMessage(String message) {
                    JSObject e = new JSObject();
                    e.put("data", message);
                    notifyListeners("clientMessage", e);
                }

                @Override
                public void onClose(int code, String reason, boolean remote) {
                    JSObject e = new JSObject();
                    e.put("code", code);
                    e.put("reason", reason == null ? "" : reason);
                    notifyListeners("clientClose", e);
                }

                @Override
                public void onError(Exception ex) {
                    // onClose follows with the code; nothing to add here.
                }
            };
            client.setConnectionLostTimeout(15);
            client.connect();
            call.resolve();
        } catch (Exception ex) {
            call.reject("Bad address: " + ex.getMessage());
        }
    }

    @PluginMethod
    public void clientSend(PluginCall call) {
        WebSocketClient c = client;
        if (c != null && c.isOpen()) {
            try {
                c.send(call.getString("data", ""));
            } catch (Exception ignored) {
            }
        }
        call.resolve();
    }

    @PluginMethod
    public void disconnect(PluginCall call) {
        disconnectInternal();
        call.resolve();
    }

    private void disconnectInternal() {
        WebSocketClient c = client;
        client = null;
        if (c != null) {
            try {
                c.close();
            } catch (Exception ignored) {
            }
        }
    }

    // ------------------------------------------------------------- discovery

    @PluginMethod
    public void startDiscovery(PluginCall call) {
        stopDiscoveryInternal();
        try {
            WifiManager wifi = (WifiManager) getContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
            if (wifi != null) {
                // Many phones drop broadcast packets to save power unless an
                // app holds this.
                multicastLock = wifi.createMulticastLock("fissile-lan");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
            discoverSocket = new DatagramSocket(null);
            discoverSocket.setReuseAddress(true);
            discoverSocket.setBroadcast(true);
            discoverSocket.bind(new InetSocketAddress(BEACON_PORT));
        } catch (Exception ex) {
            stopDiscoveryInternal();
            call.reject("Could not look for games: " + ex.getMessage());
            return;
        }
        discovering = true;
        final DatagramSocket sock = discoverSocket;
        discoverThread = new Thread(() -> {
            byte[] buf = new byte[2048];
            while (discovering) {
                try {
                    DatagramPacket p = new DatagramPacket(buf, buf.length);
                    sock.receive(p);
                    String json = new String(p.getData(), 0, p.getLength(), StandardCharsets.UTF_8);
                    JSObject e = new JSObject();
                    e.put("address", p.getAddress().getHostAddress());
                    e.put("beacon", json);
                    notifyListeners("hostFound", e);
                } catch (Exception ex) {
                    if (!discovering) break;
                }
            }
        }, "fissile-lan-discover");
        discoverThread.setDaemon(true);
        discoverThread.start();
        call.resolve();
    }

    @PluginMethod
    public void stopDiscovery(PluginCall call) {
        stopDiscoveryInternal();
        call.resolve();
    }

    private void stopDiscoveryInternal() {
        discovering = false;
        if (discoverSocket != null) discoverSocket.close();
        discoverSocket = null;
        discoverThread = null;
        if (multicastLock != null && multicastLock.isHeld()) multicastLock.release();
        multicastLock = null;
    }

    // --------------------------------------------------------------- helpers

    /** IPv4 addresses of every live, non-loopback interface (Wi-Fi, hotspot). */
    private static List<String> localAddresses() {
        List<String> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress a : Collections.list(ni.getInetAddresses())) {
                    if (a instanceof Inet4Address) out.add(a.getHostAddress());
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    /** Each interface's broadcast address, plus the global one. On a hotspot
     *  the host is the access point and the global broadcast may leave by the
     *  wrong interface, so the per-interface addresses matter. */
    private static List<InetAddress> broadcastTargets() {
        List<InetAddress> out = new ArrayList<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress b = ia.getBroadcast();
                    if (b != null && !out.contains(b)) out.add(b);
                }
            }
            out.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception ignored) {
        }
        return out;
    }

    @Override
    protected void handleOnDestroy() {
        stopHostInternal();
        disconnectInternal();
        stopDiscoveryInternal();
        super.handleOnDestroy();
    }
}
