#include <jni.h>
#include <stdbool.h>
#include <stdint.h>
#include <stdlib.h>

extern bool monify_bootstrap(const double *input, size_t count, size_t horizon,
                            uint8_t keep_drift, double *output, size_t out_count);

JNIEXPORT jdoubleArray JNICALL Java_app_monify_test_QuantPlugin_bootstrapNative(
    JNIEnv *env, jclass plugin, jdoubleArray returns, jint horizon, jboolean keep_drift) {
    (void)plugin;
    if (!returns || horizon < 1 || horizon > 126) {
        return NULL;
    }
    jsize count = (*env)->GetArrayLength(env, returns);
    if (count < 100 || count > 4096) {
        return NULL;
    }
    jdouble *input = (*env)->GetDoubleArrayElements(env, returns, NULL);
    if (!input) {
        return NULL;
    }
    jdouble values[4 + 5 * 127] = {0};
    jsize length = 4 + 5 * (horizon + 1);
    bool ok = monify_bootstrap(input, (size_t)count, (size_t)horizon,
                              keep_drift, values, (size_t)length);
    (*env)->ReleaseDoubleArrayElements(env, returns, input, JNI_ABORT);
    if (!ok) {
        return NULL;
    }
    jdoubleArray result = (*env)->NewDoubleArray(env, length);
    if (result) {
        (*env)->SetDoubleArrayRegion(env, result, 0, length, values);
    }
    return result;
}
