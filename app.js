// Global variables
let videoStream = null;
let scanning = false;
let scannedItems = [];
const { jsPDF } = window.jspdf;

// DOM elements
const videoElement = document.getElementById('qr-video');
const canvasElement = document.getElementById('qr-canvas');
const scanBtn = document.getElementById('scan-btn');
const stopScanBtn = document.getElementById('stop-scan-btn');
const generatePdfBtn = document.getElementById('generate-pdf-btn');
const shareWhatsappBtn = document.getElementById('share-whatsapp-btn');
const clearAllBtn = document.getElementById('clear-all-btn');
const scannedItemsContainer = document.getElementById('scanned-items');
const totalDisplay = document.getElementById('total-display');
const customerNameInput = document.getElementById('customer-name');
const customerPhoneInput = document.getElementById('customer-phone');

// Initialize the app
function init() {
    updateScannedItemsDisplay();
    scanBtn.addEventListener('click', startScanning);
    stopScanBtn.addEventListener('click', stopScanning);
    generatePdfBtn.addEventListener('click', generatePdf);
    shareWhatsappBtn.addEventListener('click', shareViaWhatsApp);
    clearAllBtn.addEventListener('click', clearAll);
}

// Check camera support
function hasGetUserMedia() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

// Start scanning QR codes
async function startScanning() {
    if (!hasGetUserMedia()) {
        alert('Your browser doesn\'t support camera access. Please try Chrome or Safari on mobile.');
        return;
    }

    try {
        videoStream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' }
        });
        videoElement.srcObject = videoStream;
        videoElement.play();

        scanBtn.disabled = true;
        stopScanBtn.disabled = false;
        scanning = true;

        requestAnimationFrame(scanQrCode);
    } catch (err) {
        console.error('Error accessing camera:', err);
        alert('Could not access the camera. Please ensure you have granted camera permissions.');
    }
}

// Stop scanning QR codes
function stopScanning() {
    if (videoStream) {
        videoStream.getTracks().forEach(track => track.stop());
        videoStream = null;
    }
    scanning = false;
    scanBtn.disabled = false;
    stopScanBtn.disabled = true;
}

// Scan QR code from video stream
function scanQrCode() {
    if (!scanning) return;

    const canvas = canvasElement;
    const video = videoElement;
    const canvasContext = canvas.getContext('2d');

    if (video.readyState === video.HAVE_ENOUGH_DATA) {
        canvas.height = video.videoHeight;
        canvas.width = video.videoWidth;
        canvasContext.drawImage(video, 0, 0, canvas.width, canvas.height);

        const imageData = canvasContext.getImageData(0, 0, canvas.width, canvas.height);
        const qrCode = jsQR(imageData.data, imageData.width, imageData.height);

        if (qrCode) {
            try {
                const itemData = JSON.parse(qrCode.data);
                if (isValidItem(itemData)) {
                    handleScannedItem(itemData);
                } else {
                    alert('Invalid QR code format. Please scan a valid product QR code.');
                }
            } catch (e) {
                alert('Invalid QR code data. Please scan a valid product QR code.');
            }
        }
    }

    if (scanning) {
        requestAnimationFrame(scanQrCode);
    }
}

// Validate scanned item data
function isValidItem(item) {
    return item &&
        typeof item === 'object' &&
        'item' in item &&
        'price' in item &&
        'sku' in item;
}

// Handle scanned item with duplicate SKU check and design grouping
function handleScannedItem(itemData) {
    // First check for duplicate SKU across all items
    let duplicateFound = false;
    let duplicateItemIndex = -1;
    let duplicateColorIndex = -1;

    scannedItems.forEach((item, i) => {
        item.colors.forEach((color, j) => {
            if (color.sku === itemData.sku) {
                duplicateFound = true;
                duplicateItemIndex = i;
                duplicateColorIndex = j;
            }
        });
    });

    if (duplicateFound) {
        const duplicateItem = scannedItems[duplicateItemIndex];
        const duplicateColor = duplicateItem.colors[duplicateColorIndex];

        if (confirm(`Duplicate item found (SKU: ${itemData.sku}). Add another one?`)) {
            duplicateColor.quantity += 1;
            duplicateItem.quantity += 1;
            updateScannedItemsDisplay();
            stopScanning();
        }
        return;
    }

    // If not a duplicate, check for same design to group
    const sameDesignIndex = scannedItems.findIndex(item =>
        item.item === itemData.item &&
        item.design === (itemData.design || 'N/A') &&
        item.price === itemData.price
    );

    if (sameDesignIndex >= 0) {
        // Add to existing design group
        const existingItem = scannedItems[sameDesignIndex];
        const existingColorIndex = existingItem.colors.findIndex(
            color => color.name === (itemData.color || 'N/A')
        );

        if (existingColorIndex >= 0) {
            // Same color exists, increment quantity
            existingItem.colors[existingColorIndex].quantity += 1;
        } else {
            // New color variant, add to colors array
            existingItem.colors.push({
                name: itemData.color || 'N/A',
                quantity: 1,
                sku: itemData.sku
            });
        }
        existingItem.quantity += 1;
    } else {
        // New item with new design
        scannedItems.push({
            item: itemData.item,
            design: itemData.design || 'N/A',
            price: itemData.price,
            quantity: 1,
            colors: [{
                name: itemData.color || 'N/A',
                quantity: 1,
                sku: itemData.sku
            }]
        });
    }

    updateScannedItemsDisplay();
    stopScanning();
}

// Update the display of scanned items
function updateScannedItemsDisplay() {
    if (scannedItems.length === 0) {
        scannedItemsContainer.innerHTML = '<p class="empty-message">No items scanned yet</p>';
        generatePdfBtn.disabled = true;
        shareWhatsappBtn.disabled = true;
        totalDisplay.innerHTML = '<strong>Total: ₹0</strong>';
        return;
    }

    generatePdfBtn.disabled = false;
    shareWhatsappBtn.disabled = false;
    scannedItemsContainer.innerHTML = '';

    scannedItems.forEach((item, index) => {
        const itemElement = document.createElement('div');
        itemElement.className = 'item-card';

        // Format colors with quantities (e.g., "2 Black, 1 Red")
        const colorsText = item.colors.map(c => {
            return c.quantity > 1 ? `${c.quantity} ${c.name}` : c.name;
        }).join(', ');

        // Format SKUs
        const skusText = item.colors.map(c => c.sku).join(', ');

        itemElement.innerHTML = `
            <h3>${item.item} (${item.quantity})</h3>
            <div class="item-details">
                <div><span>Design:</span> <span>${item.design}</span></div>
                <div><span>Colors:</span> <span>${colorsText}</span></div>
                <div><span>Price:</span> <span>₹${item.price.toFixed(2)}</span></div>
                <div><span>Total:</span> <span>₹${(item.price * item.quantity).toFixed(2)}</span></div>
                <div><span>SKUs:</span> <span>${skusText}</span></div>
            </div>
            <div class="item-actions">
                <button onclick="removeItem(${index})" class="btn small danger"><i class="fas fa-trash"></i></button>
                <button onclick="decreaseQuantity(${index})" class="btn small"><i class="fas fa-minus"></i></button>
                <button onclick="increaseQuantity(${index})" class="btn small"><i class="fas fa-plus"></i></button>
            </div>
        `;
        scannedItemsContainer.appendChild(itemElement);
    });

    const total = calculateTotal();
    totalDisplay.innerHTML = `<strong>Total: ₹${total.toFixed(2)}</strong>`;
}

// Calculate total price
function calculateTotal() {
    return scannedItems.reduce((sum, item) => sum + (item.price * item.quantity), 0);
}

// Remove item from the list
window.removeItem = function (index) {
    scannedItems.splice(index, 1);
    updateScannedItemsDisplay();
};

// Increase item quantity
window.increaseQuantity = function (index) {
    if (scannedItems[index].colors.length > 1) {
        const colorOptions = scannedItems[index].colors.map((color, i) =>
            `${i + 1}. ${color.name} (${color.quantity})`).join('\n');
        const colorIndex = prompt(`Which color to increase?\n${colorOptions}`);

        if (colorIndex !== null && !isNaN(colorIndex)) {
            const selectedIndex = parseInt(colorIndex) - 1;
            if (selectedIndex >= 0 && selectedIndex < scannedItems[index].colors.length) {
                scannedItems[index].colors[selectedIndex].quantity += 1;
                scannedItems[index].quantity += 1;
                updateScannedItemsDisplay();
            }
        }
    } else {
        scannedItems[index].colors[0].quantity += 1;
        scannedItems[index].quantity += 1;
        updateScannedItemsDisplay();
    }
};

// Decrease item quantity
window.decreaseQuantity = function (index) {
    if (scannedItems[index].colors.length > 1) {
        const colorOptions = scannedItems[index].colors.map((color, i) =>
            `${i + 1}. ${color.name} (${color.quantity})`).join('\n');
        const colorIndex = prompt(`Which color to decrease?\n${colorOptions}`);

        if (colorIndex !== null && !isNaN(colorIndex)) {
            const selectedIndex = parseInt(colorIndex) - 1;
            if (selectedIndex >= 0 && selectedIndex < scannedItems[index].colors.length) {
                if (scannedItems[index].colors[selectedIndex].quantity > 1) {
                    scannedItems[index].colors[selectedIndex].quantity -= 1;
                    scannedItems[index].quantity -= 1;
                } else {
                    if (scannedItems[index].colors.length > 1) {
                        scannedItems[index].colors.splice(selectedIndex, 1);
                        scannedItems[index].quantity -= 1;
                    } else {
                        removeItem(index);
                    }
                }
                updateScannedItemsDisplay();
            }
        }
    } else {
        if (scannedItems[index].quantity > 1) {
            scannedItems[index].colors[0].quantity -= 1;
            scannedItems[index].quantity -= 1;
        } else {
            removeItem(index);
        }
        updateScannedItemsDisplay();
    }
};

// Generate PDF with grouped items
function generatePdf() {
    const customerName = customerNameInput.value.trim();
    const customerPhone = customerPhoneInput.value.trim();

    if (!customerName || !customerPhone) {
        alert('Please enter customer name and phone number.');
        return;
    }

    if (scannedItems.length === 0) {
        alert('No items scanned. Please scan at least one item.');
        return;
    }

    const doc = new jsPDF();

    // Title and company details
    doc.setFontSize(18);
    doc.setTextColor(40, 40, 40);
    doc.text('ORDER FORM', 105, 15, { align: 'center' });

    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text('Race Boy Children Tailor', 105, 22, { align: 'center' });
    //doc.text('7/2186, Pastagya Sheri Rampura Nr. petrol pump Surat-395003', 105, 27, { align: 'center' });
    //doc.text('Phone: 9913088639', 105, 32, { align: 'center' });
    //doc.text('GSTIN: 24BICPS6779K1ZK', 105, 37, { align: 'center' });

    // Customer details
    doc.setFontSize(12);
    doc.setTextColor(40, 40, 40);
    doc.text(`Customer Name: ${customerName}`, 14, 40);
    doc.text(`Phone: ${customerPhone}`, 14, 47);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, 14, 54);
    doc.text(`Order ID: ${Math.random().toString(36).substring(2, 10).toUpperCase()}`, 14, 61);

    // Prepare items data with grouped colors
    const itemsData = scannedItems.map(item => {
        const colorsText = item.colors.map(c => {
            return c.quantity > 1 ? `${c.quantity} ${c.name}` : c.name;
        }).join(', ');

        const skusText = item.colors.map(c => c.sku).join(', ');

        return [
            item.item,
            colorsText,
            item.design,
            item.quantity,
            `₹${item.price.toFixed(2)}`,
            `₹${(item.price * item.quantity).toFixed(2)}`,
            skusText
        ];
    });

    const total = calculateTotal();

    // Create table with grouped items
    doc.autoTable({
        startY: 70,
        head: [['Item', 'Colors', 'Design', 'Qty', 'Unit Price', 'Total', 'SKUs']],
        body: itemsData,
        foot: [['', '', '', '', '', 'Subtotal:', `₹${total.toFixed(2)*9}`]],
        styles: {
            fontSize: 10,
            cellPadding: 5,
            textColor: [40, 40, 40]
        },
        headStyles: {
            fillColor: [66, 133, 244],
            textColor: [255, 255, 255]
        },
        footStyles: {
            fillColor: [245, 245, 245],
            textColor: [40, 40, 40],
            fontStyle: 'bold'
        }
    });

    doc.setFontSize(12);
    doc.setTextColor(40, 40, 40);
    doc.text(`Total Amount: ₹${total.toFixed(2)*9}`, 14, doc.lastAutoTable.finalY + 15);

    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text('Note:- Final price may vary according to quantity and in actual bill.', 105, doc.lastAutoTable.finalY + 20, { align: 'center' });
    doc.text('Please contact us for any queries!', 105, doc.lastAutoTable.finalY + 25, { align: 'center' });
    doc.text('Thank you for your order!', 105, doc.lastAutoTable.finalY + 30, { align: 'center' });

    const fileName = `Order_${customerName}_${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(fileName);

    return { doc, fileName };
}

// Share via WhatsApp
async function shareViaWhatsApp() {
    const customerName = customerNameInput.value.trim();
    const customerPhone = customerPhoneInput.value.trim();

    if (!customerName || !customerPhone) {
        alert('Please enter customer name and phone number.');
        return;
    }

    if (scannedItems.length === 0) {
        alert('No items scanned. Please scan at least one item.');
        return;
    }

    const { doc } = generatePdf();

    try {
        const pdfBlob = doc.output('blob');
        const pdfFile = new File([pdfBlob], 'order.pdf', { type: 'application/pdf' });

        if (navigator.share && navigator.canShare && navigator.canShare({ files: [pdfFile] })) {
            await navigator.share({
                title: `Order for ${customerName}`,
                text: `Here's the order details for ${customerName}`,
                files: [pdfFile]
            });
        } else {
            const phoneNumber = customerPhone.replace(/[^0-9]/g, '');
            const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(`Hi ${customerName}, here's your order details`)}`;
            window.open(whatsappUrl, '_blank');
            doc.save(`Order_${customerName}_${new Date().toISOString().slice(0, 10)}.pdf`);
        }
    } catch (err) {
        console.error('Error sharing:', err);
        alert('Could not share via WhatsApp. The PDF has been downloaded instead.');
        doc.save(`Order_${customerName}_${new Date().toISOString().slice(0, 10)}.pdf`);
    }
}

// Clear all scanned items and form
function clearAll() {
    if (scannedItems.length > 0 || customerNameInput.value || customerPhoneInput.value) {
        if (!confirm('Are you sure you want to clear all items and customer details?')) {
            return;
        }
    }

    scannedItems = [];
    customerNameInput.value = '';
    customerPhoneInput.value = '';
    updateScannedItemsDisplay();
    stopScanning();
}

// Start the app
init();