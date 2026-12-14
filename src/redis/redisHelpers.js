const { redis } = require("./connection");

// Set Cache
const setCache = async (key, value, minutes = 1) => {
    if(!key || !value) return false;

    try 
    {
        if(minutes < 1) await redis.set(key, JSON.stringify(value)); // Set as infinity
        else await redis.set(key, JSON.stringify(value), "EX", minutes * 60);
        return true;
    } 
    catch (error) 
    {
        console.log("Failed to set cache", error.message);
        return false;
    }
};

// Get Cache
const getCache = async (key) => {
    if(!key) return null;

    try 
    {
        const data = await redis.get(key);
        return data ? JSON.parse(data) : null;
    } 
    catch(error) 
    {
        console.log("Failed to get cache", error.message);
        return null;
    }
};

// Delete Cache
const deleteCache = async (key) => {
    if(!key) return false;

    try 
    {
        const isExist = await redis.exists(key);
        if(!isExist) return false;
        await redis.del(key);
        return true;
    } 
    catch(error) 
    {
        console.log("Failed to delete cache", error.message);
        return false;
    }
};

// Delete cache by pattern
const deleteCacheByPattern = async (pattern) => {
    if(!pattern) return false;

    try 
    {
        const keys = await redis.keys(pattern);
        if(keys.length === 0) return false;

        await redis.del(...keys);
        return true;
    }
    catch(error)
    {
        console.log("Failed to delete cache by pattern", error.message);
        return false;
    }
};

// Get and delete cache
const getAndDeleteCache = async (key) => {
    if(!key) return null;

    try 
    {
        const data = await redis.getdel(key);
        return data ? JSON.parse(data) : null;
    } 
    catch(error) 
    {
        console.log("Failed to get and delete cache", error.message);
        return null;
    }
};

// Delete multi caches
const deleteMultiCaches = async (...keys) => {
    if(!keys.length) return false;
    try 
    {
        await Promise.all(keys.map(key => deleteCacheByPattern(key)));
        return true;
    } 
    catch(error) 
    {
        console.log("Failed to delete multi caches", error.message);
        return false;
    }
};

module.exports = { setCache, getCache, deleteCache, deleteCacheByPattern, getAndDeleteCache, deleteMultiCaches };