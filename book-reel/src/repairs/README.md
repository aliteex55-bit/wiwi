One file per picture, `<key>.py`, defining `FIXES = {("<key>", "faces"): [dict(...), ...]}` in the format of
`src/inpaint.py` (boxes and polygons in the stored picture's own pixels). Run with
`flock /tmp/heavy.lock python3 src/inpaint.py MODEL_DIR <key>:faces`.
