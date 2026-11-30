package app.monify.test;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "MonifyQuant")
public class QuantPlugin extends Plugin {
    private static final boolean AVAILABLE = loadLibrary();

    private static boolean loadLibrary() {
        try {
            System.loadLibrary("monify_quant");
            return true;
        } catch (UnsatisfiedLinkError e) {
            return false;
        }
    }

    private static native double[] bootstrapNative(double[] returns, int horizon, boolean keepDrift);

    @PluginMethod
    public void scenarios(PluginCall call) {
        if (!AVAILABLE) {
            call.unavailable("The Rust engine is unavailable in this APK.");
            return;
        }
        JSArray history = call.getArray("returns");
        int horizon = call.getInt("horizon", 0);
        if (history == null || history.length() < 100 || history.length() > 4096
                || horizon < 1 || horizon > 126) {
            call.reject("Invalid scenario input.");
            return;
        }
        double[] returns = new double[history.length()];
        for (int i = 0; i < returns.length; i++) {
            returns[i] = history.optDouble(i);
        }
        double[] values = bootstrapNative(returns, horizon, call.getBoolean("keepDrift", false));
        if (values == null) {
            call.reject("The Rust engine could not calculate scenarios for these returns.");
            return;
        }

        JSArray bands = new JSArray();
        for (int i = 4; i < values.length; i += 5) {
            bands.put(new JSObject()
                .put("p5", values[i])
                .put("p25", values[i + 1])
                .put("p50", values[i + 2])
                .put("p75", values[i + 3])
                .put("p95", values[i + 4]));
        }
        call.resolve(new JSObject()
            .put("bands", bands)
            .put("paths", 4000)
            .put("horizon", horizon)
            .put("chanceOfLoss", values[0])
            .put("chanceOfDrawdown10", values[1])
            .put("var95", values[2])
            .put("shortfall95", values[3]));
    }
}
