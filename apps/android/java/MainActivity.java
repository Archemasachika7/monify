package app.monify.test;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle state) {
        registerPlugin(QuantPlugin.class);
        registerPlugin(FileExportPlugin.class);
        super.onCreate(state);
    }
}
