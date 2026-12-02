package app.monify.test;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.IOException;
import java.io.OutputStream;

@CapacitorPlugin(name = "MonifyFiles")
public class FileExportPlugin extends Plugin {
    private static final int MAX_BYTES = 4 * 1024 * 1024;

    @PluginMethod
    public void save(PluginCall call) {
        String data = call.getString("data");
        String name = call.getString("name", "");
        if (data == null || data.length() > 4 * ((MAX_BYTES + 2) / 3) || name.isEmpty() || name.length() > 1024) {
            call.reject("Invalid file or filename.");
            return;
        }
        Intent create = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        create.addCategory(Intent.CATEGORY_OPENABLE);
        create.setType("application/octet-stream");
        create.putExtra(Intent.EXTRA_TITLE, name);
        startActivityForResult(call, create, "saveSelected");
    }

    @ActivityCallback
    private void saveSelected(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent response = result.getData();
        Uri uri = response == null ? null : response.getData();
        if (result.getResultCode() != Activity.RESULT_OK || uri == null) {
            call.reject("Save cancelled.");
            return;
        }
        getBridge().execute(() -> {
            try {
                byte[] bytes = Base64.decode(call.getString("data", ""), Base64.DEFAULT);
                if (bytes.length > MAX_BYTES) throw new IOException("File is too large.");
                try (OutputStream target = getContext().getContentResolver().openOutputStream(uri, "wt")) {
                    if (target == null) throw new IOException("Location is unavailable.");
                    target.write(bytes);
                }
                call.resolve();
            } catch (IOException | IllegalArgumentException | SecurityException ex) {
                call.reject("Could not write the selected file.", ex);
            }
        });
    }
}
