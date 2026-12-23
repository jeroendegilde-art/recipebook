// Making a photo small enough: for the model to read, or to keep in a recipe.

export function downscale(file, { edge = 1568, quality = 0.85, maxBytes = Infinity } = {}) {
    return new Promise((resolve, reject) => {
        const url = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => {
            URL.revokeObjectURL(url);
            const canvas = document.createElement('canvas');
            let size = edge;
            let q = quality;
            let base64;
            // A busy photo can still be too large: smaller steps until it fits.
            for (let attempt = 0; attempt < 6; attempt++) {
                const scale = Math.min(1, size / Math.max(img.width, img.height));
                canvas.width = Math.max(1, Math.round(img.width * scale));
                canvas.height = Math.max(1, Math.round(img.height * scale));
                const context = canvas.getContext('2d');
                context.fillStyle = '#ffffff'; // a see-through PNG would turn black
                context.fillRect(0, 0, canvas.width, canvas.height);
                context.drawImage(img, 0, 0, canvas.width, canvas.height);
                base64 = canvas.toDataURL('image/jpeg', q);
                if (base64.length * 0.75 <= maxBytes) break;
                size *= 0.8;
                q = Math.max(0.5, q - 0.05);
            }
            resolve({ base64, type: 'image/jpeg', name: file.name });
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This photo could not be read.')); };
        img.src = url;
    });
}
