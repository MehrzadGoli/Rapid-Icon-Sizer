// Show the plugin UI
figma.showUI(__html__, { width: 320, height: 480 });

// Handle messages from the UI
figma.ui.onmessage = async (msg) => {
  if (msg.type === 'export-icons') {
    try {
      await exportIcons(msg.sizes);
      figma.ui.postMessage({ type: 'export-complete' });
      figma.closePlugin('Icons prepared for export!');
    } catch (error) {
      console.error('Export error:', error);
      figma.ui.postMessage({ 
        type: 'export-error', 
        message: error.message 
      });
    }
  }
};

async function exportIcons(sizes) {
  const selection = figma.currentPage.selection;
  
  if (selection.length === 0) {
    throw new Error('Please select at least one frame or component');
  }
  
  if (!sizes || !Array.isArray(sizes) || sizes.length === 0) {
    throw new Error('Please provide valid sizes array');
  }
  
  console.log('Starting export process...');
  console.log('Sizes:', sizes);
  
  // Check if "Latest Icon" page already exists
  let exportPage = figma.root.children.find(page => page.name === "Latest Icon");
  if (!exportPage) {
    exportPage = figma.createPage();
    exportPage.name = "Latest Icon";
    // Set white background for new pages
    exportPage.backgrounds = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
  }
  
  // Switch to the export page
  figma.currentPage = exportPage;
  
  // Calculate starting position
  let currentX = 100;
  let currentY = 100;
  
  const spacing = 150;
  let maxRowHeight = 0;
  let iconsInCurrentRow = 0;
  const maxIconsPerRow = 8;
  
  let totalIcons = 0;
  
  // Process each selected item from the original page
  for (const node of selection) {
    console.log('Processing node:', node.name, node.type);
    
    if (node.type === 'FRAME' || node.type === 'COMPONENT' || node.type === 'COMPONENT_SET') {
      const icons = await processNode(node);
      console.log('Found icons:', icons.length);
      
      // Create copies in different sizes
      for (const icon of icons) {
        console.log('Creating copies for icon:', icon.name);
        
        for (const size of sizes) {
          // Clone the original node
          const clonedNode = icon.node.clone();
          
          // Calculate scale factor
          const originalSize = Math.max(clonedNode.width, clonedNode.height);
          const scaleFactor = size / originalSize;
          
          // Resize the clone
          clonedNode.resize(clonedNode.width * scaleFactor, clonedNode.height * scaleFactor);
          
          // Generate the proper name with size
          const exportName = icon.name.replace(/\s+/g, '-').toLowerCase() + '-' + size + 'px';
          clonedNode.name = exportName;
          
          // Position it in a grid
          clonedNode.x = currentX;
          clonedNode.y = currentY;
          
          // Add to the export page
          exportPage.appendChild(clonedNode);
          
          // Track the tallest icon in this row
          maxRowHeight = Math.max(maxRowHeight, clonedNode.height);
          
          // Update position for next icon
          currentX += spacing;
          iconsInCurrentRow++;
          totalIcons++;
          
          // Move to next row if needed
          if (iconsInCurrentRow >= maxIconsPerRow) {
            currentX = 100;
            currentY += maxRowHeight + 50;
            maxRowHeight = 0;
            iconsInCurrentRow = 0;
          }
          
          console.log('Created copy:', exportName, 'at size', size);
        }
      }
    }
  }
  
  // Select all newly created icons on the export page
  const newNodes = exportPage.children.filter(child => 
    (child.type === 'COMPONENT' || child.type === 'FRAME') && 
    child.name.includes('-px') // Only select the newly created icons with size suffix
  );
  exportPage.selection = newNodes;
  
  // Zoom to fit the new icons
  if (newNodes.length > 0) {
    figma.viewport.scrollAndZoomIntoView(newNodes);
  }
  
  // Show success message
  const pageAction = exportPage.children.length > totalIcons ? "Added to" : "Created";
  figma.notify(`✅ ${pageAction} ${totalIcons} icons in "${exportPage.name}" page. Select icons and use Figma's export panel to download them.`, { timeout: 5000 });
  
  console.log('Created', totalIcons, 'resized copies in export page');
}

async function processNode(node) {
  const icons = [];
  
  if (node.type === 'COMPONENT_SET') {
    // Handle component sets (variants)
    const componentSetName = node.name;
    
    for (const child of node.children) {
      if (child.type === 'COMPONENT') {
        const iconName = generateIconName(componentSetName, child);
        icons.push({
          node: child,
          name: iconName
        });
      }
    }
  } else if (node.type === 'COMPONENT') {
    // Handle individual components
    const parentName = node.parent && node.parent.type === 'COMPONENT_SET' 
      ? node.parent.name 
      : node.name;
    const iconName = generateIconName(parentName, node);
    
    icons.push({
      node: node,
      name: iconName
    });
  } else if (node.type === 'FRAME') {
    // Handle frames - look for components inside
    for (const child of node.children) {
      if (child.type === 'COMPONENT' || child.type === 'COMPONENT_SET') {
        const childIcons = await processNode(child);
        icons.push(...childIcons);
      }
    }
  }
  
  return icons;
}

function generateIconName(baseName, componentNode) {
  // Clean the base name
  let iconName = baseName.replace(/[^a-zA-Z0-9\s-_]/g, '').trim();
  
  // Get variant properties if available
  if (componentNode.variantProperties) {
    const variants = [];
    
    for (const property in componentNode.variantProperties) {
      const value = componentNode.variantProperties[property];
      let variantValue = value;
      
      // Handle special naming conventions
      if (property.toLowerCase().includes('fill') || property.toLowerCase().includes('state')) {
        if (value.toLowerCase() === 'yes' || value.toLowerCase() === 'true' || value.toLowerCase() === 'on') {
          variantValue = 'fill';
        } else if (value.toLowerCase() === 'no' || value.toLowerCase() === 'false' || value.toLowerCase() === 'off') {
          variantValue = 'linear';
        }
      }
      
      // Capitalize first letter
      variantValue = variantValue.charAt(0).toUpperCase() + variantValue.slice(1).toLowerCase();
      variants.push(variantValue);
    }
    
    if (variants.length > 0) {
      iconName += ' ' + variants.join(' ');
    }
  } else {
    // If no variant properties, try to extract from component name
    const componentName = componentNode.name;
    if (componentName !== baseName && componentName.includes(baseName)) {
      const variant = componentName.replace(baseName, '').trim();
      if (variant) {
        // Handle special cases
        let processedVariant = variant;
        if (variant.toLowerCase() === 'yes' || variant.toLowerCase() === 'on') {
          processedVariant = 'fill';
        } else if (variant.toLowerCase() === 'no' || variant.toLowerCase() === 'off') {
          processedVariant = 'linear';
        }
        
        processedVariant = processedVariant.charAt(0).toUpperCase() + processedVariant.slice(1).toLowerCase();
        iconName += ' ' + processedVariant;
      }
    } else if (componentName !== baseName) {
      // Use the component name as variant
      let processedVariant = componentName;
      if (componentName.toLowerCase() === 'yes' || componentName.toLowerCase() === 'on') {
        processedVariant = 'fill';
      } else if (componentName.toLowerCase() === 'no' || componentName.toLowerCase() === 'off') {
        processedVariant = 'linear';
      }
      
      processedVariant = processedVariant.charAt(0).toUpperCase() + processedVariant.slice(1).toLowerCase();
      iconName += ' ' + processedVariant;
    }
  }
  
  // Clean up the final name
  iconName = iconName.replace(/\s+/g, ' ').trim();
  
  return iconName;
}